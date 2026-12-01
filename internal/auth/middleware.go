package auth

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	"github.com/hillmatthew2000/HealthHub/internal/problem"
	"github.com/hillmatthew2000/HealthHub/pkg/logger"
)

// Context keys set by Authenticate.
const (
	principalKey = "auth.principal"
	// UserIDKey holds the authenticated user ID as a string; the request
	// logger reads it.
	UserIDKey = "user_id"
)

// TokenVerifier verifies bearer tokens. *TokenManager implements it.
type TokenVerifier interface {
	Verify(token string) (Principal, error)
}

// Account is the part of an account that decides whether tokens issued
// for it are still accepted.
type Account struct {
	Active       bool
	TokenVersion int
}

// ErrUnknownAccount is returned by an AccountLookup when the account a
// token names no longer exists.
var ErrUnknownAccount = errors.New("auth: unknown account")

// AccountLookup loads the current state of the account a token was issued
// for. It returns ErrUnknownAccount if there is no such account.
type AccountLookup interface {
	Account(ctx context.Context, userID string) (Account, error)
}

// Authenticate requires a valid bearer token and stores the principal in
// the request context. The token must also still match its account: tokens
// for deleted or deactivated accounts, and tokens issued before the
// account's password or email address last changed, are rejected.
func Authenticate(v TokenVerifier, accounts AccountLookup) gin.HandlerFunc {
	return func(c *gin.Context) {
		token, ok := bearerToken(c.GetHeader("Authorization"))
		if !ok {
			c.Header("WWW-Authenticate", `Bearer realm="healthhub"`)
			problem.Write(c, problem.New(http.StatusUnauthorized, problem.CodeUnauthorized,
				"A bearer token is required."))
			return
		}
		p, err := v.Verify(token)
		if err != nil {
			invalidToken(c)
			return
		}
		acct, err := accounts.Account(c.Request.Context(), p.UserID)
		switch {
		case errors.Is(err, ErrUnknownAccount):
			invalidToken(c)
			return
		case err != nil:
			logger.Error("request failed",
				zap.String("op", "load account for token"),
				zap.String("request_id", c.GetString(problem.RequestIDKey)),
				zap.Error(err),
			)
			problem.Write(c, problem.Internal())
			return
		case !acct.Active || acct.TokenVersion != p.TokenVersion:
			invalidToken(c)
			return
		}
		SetPrincipal(c, p)
		c.Next()
	}
}

// invalidToken rejects a bearer token without saying why, so a caller
// cannot tell a forged token from a revoked one.
func invalidToken(c *gin.Context) {
	c.Header("WWW-Authenticate", `Bearer realm="healthhub", error="invalid_token"`)
	problem.Write(c, problem.New(http.StatusUnauthorized, problem.CodeInvalidToken,
		"The access token is invalid or has expired."))
}

// Require allows the request only if the principal may perform action on
// resource. It must run after Authenticate.
func Require(resource Resource, action Action) gin.HandlerFunc {
	return func(c *gin.Context) {
		p, ok := PrincipalFrom(c)
		if !ok {
			problem.Write(c, problem.New(http.StatusUnauthorized, problem.CodeUnauthorized,
				"Authentication is required."))
			return
		}
		if !p.Can(resource, action) {
			// Do not echo the caller's roles or the required roles.
			problem.Write(c, problem.Forbidden())
			return
		}
		c.Next()
	}
}

// SetPrincipal stores p in the request context.
func SetPrincipal(c *gin.Context, p Principal) {
	c.Set(principalKey, p)
	c.Set(UserIDKey, p.UserID)
}

// PrincipalFrom returns the authenticated principal, if any.
func PrincipalFrom(c *gin.Context) (Principal, bool) {
	v, ok := c.Get(principalKey)
	if !ok {
		return Principal{}, false
	}
	p, ok := v.(Principal)
	return p, ok
}

// bearerToken extracts the token from an "Authorization: Bearer <token>"
// header. The scheme is case-insensitive per RFC 7235.
func bearerToken(header string) (string, bool) {
	scheme, token, found := strings.Cut(strings.TrimSpace(header), " ")
	if !found || !strings.EqualFold(scheme, "Bearer") {
		return "", false
	}
	token = strings.TrimSpace(token)
	return token, token != ""
}

// Package auth implements authentication (JWT access tokens, password
// hashing) and role based authorisation.
package auth

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

// ErrInvalidToken is returned for any token that fails verification. The
// underlying reason is deliberately not exposed to clients.
var ErrInvalidToken = errors.New("auth: invalid or expired token")

// clockSkew is the leeway allowed when checking exp, nbf and iat.
const clockSkew = 30 * time.Second

// Principal is the authenticated caller.
type Principal struct {
	UserID string
	Email  string
	Roles  []Role
	// TokenVersion is the account's token version when the token was
	// issued. Authenticate rejects the token once the account's version has
	// moved on (after a password or email change).
	TokenVersion int
}

// Can reports whether the principal may perform action on resource.
func (p Principal) Can(resource Resource, action Action) bool {
	return Can(p.Roles, resource, action)
}

// claims is the JWT payload.
type claims struct {
	Email        string `json:"email"`
	Roles        []Role `json:"roles"`
	TokenVersion int    `json:"tokenVersion"`
	jwt.RegisteredClaims
}

// TokenConfig configures a TokenManager.
type TokenConfig struct {
	Secret   []byte
	Issuer   string
	Audience string
	TTL      time.Duration
}

// TokenManager issues and verifies HS256 signed access tokens.
type TokenManager struct {
	cfg      TokenConfig
	now      func() time.Time
	parser   *jwt.Parser
	verified *verifiedTokens
}

// NewTokenManager validates cfg and returns a TokenManager.
func NewTokenManager(cfg TokenConfig) (*TokenManager, error) {
	if len(cfg.Secret) < 32 {
		return nil, errors.New("auth: token secret must be at least 32 bytes")
	}
	if cfg.Issuer == "" || cfg.Audience == "" {
		return nil, errors.New("auth: token issuer and audience are required")
	}
	if cfg.TTL <= 0 {
		return nil, errors.New("auth: token TTL must be positive")
	}
	m := &TokenManager{cfg: cfg, now: time.Now, verified: newVerifiedTokens(maxVerifiedTokens)}
	m.parser = jwt.NewParser(
		// Pin the algorithm: rejects "none", RS/ES confusion and anything else.
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithIssuer(cfg.Issuer),
		jwt.WithAudience(cfg.Audience),
		jwt.WithExpirationRequired(),
		jwt.WithIssuedAt(),
		jwt.WithLeeway(clockSkew),
		jwt.WithTimeFunc(func() time.Time { return m.now() }),
	)
	return m, nil
}

// TTL returns the lifetime of issued tokens.
func (m *TokenManager) TTL() time.Duration { return m.cfg.TTL }

// Issue signs a new access token for p.
func (m *TokenManager) Issue(p Principal) (token string, expiresAt time.Time, err error) {
	if p.UserID == "" {
		return "", time.Time{}, errors.New("auth: principal has no user ID")
	}
	if p.TokenVersion < 1 {
		return "", time.Time{}, errors.New("auth: principal has no token version")
	}
	now := m.now().UTC().Truncate(time.Second)
	expiresAt = now.Add(m.cfg.TTL)
	c := claims{
		Email:        p.Email,
		Roles:        p.Roles,
		TokenVersion: p.TokenVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			ID:        uuid.NewString(),
			Subject:   p.UserID,
			Issuer:    m.cfg.Issuer,
			Audience:  jwt.ClaimStrings{m.cfg.Audience},
			IssuedAt:  jwt.NewNumericDate(now),
			NotBefore: jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expiresAt),
		},
	}
	token, err = jwt.NewWithClaims(jwt.SigningMethodHS256, c).SignedString(m.cfg.Secret)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("auth: sign token: %w", err)
	}
	return token, expiresAt, nil
}

// Verify checks the signature and registered claims of token and returns
// the principal it was issued for. A token that passed before is not
// parsed again, but its validity period is still checked; see
// verifiedTokens.
func (m *TokenManager) Verify(token string) (Principal, error) {
	key := sha256.Sum256([]byte(token))
	now := m.now()
	if p, found, ok := m.verified.lookup(key, now); found {
		if !ok {
			return Principal{}, ErrInvalidToken
		}
		return p, nil
	}
	p, e, err := m.parse(token)
	if err != nil {
		return Principal{}, err
	}
	m.verified.add(key, e, now)
	return p, nil
}

// parse fully verifies token. It also returns the period in which the
// parser would accept the token.
func (m *TokenManager) parse(token string) (Principal, verifiedToken, error) {
	var c claims
	_, err := m.parser.ParseWithClaims(token, &c, func(*jwt.Token) (any, error) {
		return m.cfg.Secret, nil
	})
	// The parser requires exp, so ExpiresAt is set when err is nil.
	if err != nil || c.Subject == "" || c.ExpiresAt == nil {
		return Principal{}, verifiedToken{}, ErrInvalidToken
	}
	roles := make([]Role, 0, len(c.Roles))
	for _, r := range c.Roles {
		if r.Valid() {
			roles = append(roles, r)
		}
	}
	p := Principal{UserID: c.Subject, Email: c.Email, Roles: roles, TokenVersion: c.TokenVersion}
	e := verifiedToken{principal: p, validUntil: c.ExpiresAt.Add(clockSkew)}
	for _, t := range []*jwt.NumericDate{c.NotBefore, c.IssuedAt} {
		if t != nil && t.Add(-clockSkew).After(e.validFrom) {
			e.validFrom = t.Add(-clockSkew)
		}
	}
	return p, e, nil
}

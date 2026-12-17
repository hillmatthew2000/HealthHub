package handlers

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/go-playground/validator/v10"
	"github.com/google/uuid"
	"go.uber.org/zap"

	"github.com/hillmatthew2000/HealthHub/internal/auth"
	"github.com/hillmatthew2000/HealthHub/internal/models"
	"github.com/hillmatthew2000/HealthHub/internal/problem"
	"github.com/hillmatthew2000/HealthHub/internal/store"
	"github.com/hillmatthew2000/HealthHub/pkg/logger"
)

// UserStore is the persistence the account handlers need.
type UserStore interface {
	Create(ctx context.Context, u *models.User) error
	Get(ctx context.Context, id uuid.UUID) (*models.User, error)
	GetByEmail(ctx context.Context, email string) (*models.User, error)
	List(ctx context.Context, f store.UserFilter, page store.Page) ([]models.User, int, error)
	Update(ctx context.Context, id uuid.UUID, upd store.UserUpdate) (*models.User, error)
	SetPassword(ctx context.Context, id uuid.UUID, hash string) (*models.User, error)
	RecordLogin(ctx context.Context, id uuid.UUID) error
}

// AccountLookup adapts a UserStore to auth.AccountLookup, so Authenticate
// can reject tokens for deactivated accounts and tokens whose version is
// out of date.
type AccountLookup struct {
	Users UserStore
}

// TokenStateStore loads only what decides whether an account's tokens are
// still accepted. *store.Users implements it; AccountLookup uses it when
// its UserStore does, and loads the whole account otherwise.
type TokenStateStore interface {
	TokenState(ctx context.Context, id uuid.UUID) (active bool, tokenVersion int, err error)
}

// Account implements auth.AccountLookup.
func (a AccountLookup) Account(ctx context.Context, userID string) (auth.Account, error) {
	id, err := uuid.Parse(userID)
	if err != nil {
		return auth.Account{}, auth.ErrUnknownAccount
	}
	var acct auth.Account
	if s, ok := a.Users.(TokenStateStore); ok {
		acct.Active, acct.TokenVersion, err = s.TokenState(ctx, id)
	} else {
		var u *models.User
		if u, err = a.Users.Get(ctx, id); err == nil {
			acct = auth.Account{Active: u.Active, TokenVersion: u.TokenVersion}
		}
	}
	if errors.Is(err, store.ErrNotFound) {
		return auth.Account{}, auth.ErrUnknownAccount
	}
	if err != nil {
		return auth.Account{}, err
	}
	return acct, nil
}

// TokenIssuer issues access tokens. *auth.TokenManager implements it.
type TokenIssuer interface {
	Issue(p auth.Principal) (string, time.Time, error)
}

// AuthHandler handles authentication requests.
type AuthHandler struct {
	users             UserStore
	tokens            TokenIssuer
	passwords         *auth.PasswordHasher
	audit             Auditor
	validator         *validator.Validate
	allowRegistration bool
}

// NewAuthHandler creates a new authentication handler.
func NewAuthHandler(users UserStore, tokens TokenIssuer, passwords *auth.PasswordHasher, audit Auditor, allowRegistration bool) *AuthHandler {
	return &AuthHandler{
		users:             users,
		tokens:            tokens,
		passwords:         passwords,
		audit:             audit,
		validator:         newValidator(),
		allowRegistration: allowRegistration,
	}
}

// Login authenticates a user and returns an access token.
func (h *AuthHandler) Login(c *gin.Context) {
	var req models.AuthRequest
	if !bindJSON(c, h.validator, &req) {
		return
	}
	ctx := c.Request.Context()
	user, err := h.users.GetByEmail(ctx, NormalizeEmail(req.Email))
	switch {
	case errors.Is(err, store.ErrNotFound):
		user = &models.User{}
	case err != nil:
		internalError(c, "load user for login", err)
		return
	}

	// Verify runs a bcrypt comparison even for unknown accounts so the
	// response time does not reveal which email addresses are registered.
	if !h.passwords.Verify(user.PasswordHash, req.Password) || !user.Active {
		logger.LogSecurityEvent("login_failed", user.ID, nil)
		problem.Write(c, problem.New(http.StatusUnauthorized, problem.CodeInvalidCredentials,
			"The email address or password is incorrect."))
		return
	}

	if err := h.users.RecordLogin(ctx, uuid.MustParse(user.ID)); err != nil {
		logger.Warn("failed to record last login", zap.String("user_id", user.ID), zap.Error(err))
	}
	logger.LogSecurityEvent("login_succeeded", user.ID, nil)
	h.respondWithToken(c, http.StatusOK, user)
}

// Register creates a new user account. Self-registration is disabled unless
// ALLOW_REGISTRATION is set, and self-registered accounts receive no roles:
// an administrator must grant access explicitly.
func (h *AuthHandler) Register(c *gin.Context) {
	if !h.allowRegistration {
		problem.Write(c, problem.New(http.StatusForbidden, problem.CodeRegistrationDisabled,
			"Self-registration is disabled. Ask an administrator to create your account."))
		return
	}

	var req models.RegisterRequest
	if !bindJSON(c, h.validator, &req) {
		return
	}
	hash, err := h.passwords.Hash(req.Password)
	if err != nil {
		problem.Write(c, problem.Validation(problem.FieldError{Field: "password", Message: err.Error()}))
		return
	}
	user := &models.User{
		Email:        NormalizeEmail(req.Email),
		PasswordHash: hash,
		FirstName:    strings.TrimSpace(req.FirstName),
		LastName:     strings.TrimSpace(req.LastName),
		Active:       true,
	}
	if err := h.users.Create(c.Request.Context(), user); err != nil {
		if errors.Is(err, store.ErrConflict) {
			problem.Write(c, problem.Conflict(emailTakenMessage))
			return
		}
		internalError(c, "create user", err)
		return
	}

	logger.LogSecurityEvent("user_registered", user.ID, nil)
	h.respondWithToken(c, http.StatusCreated, user)
}

// currentUser loads the authenticated caller's account. It writes a
// problem and returns nil if the account is gone or deactivated, or if the
// caller's token predates the account's last password or email change.
func (h *AuthHandler) currentUser(c *gin.Context) *models.User {
	p, ok := auth.PrincipalFrom(c)
	if !ok {
		unauthenticated(c)
		return nil
	}
	id, err := uuid.Parse(p.UserID)
	if err != nil {
		unauthenticated(c)
		return nil
	}
	user, err := h.users.Get(c.Request.Context(), id)
	if errors.Is(err, store.ErrNotFound) || (err == nil && (!user.Active || user.TokenVersion != p.TokenVersion)) {
		problem.Write(c, problem.New(http.StatusUnauthorized, problem.CodeInvalidToken,
			"The account no longer exists or has been deactivated."))
		return nil
	}
	if err != nil {
		internalError(c, "load current user", err)
		return nil
	}
	return user
}

// RefreshToken issues a new token for a caller holding a valid one. The
// account is re-read so deactivated users and role changes take effect.
func (h *AuthHandler) RefreshToken(c *gin.Context) {
	if user := h.currentUser(c); user != nil {
		h.respondWithToken(c, http.StatusOK, user)
	}
}

// GetProfile returns the current user's profile.
func (h *AuthHandler) GetProfile(c *gin.Context) {
	if user := h.currentUser(c); user != nil {
		writeJSON(c, http.StatusOK, user.Info())
	}
}

// ChangePassword changes the current user's password. The change signs out
// every existing session, so the response carries a new token for the
// caller's current one.
func (h *AuthHandler) ChangePassword(c *gin.Context) {
	var req models.ChangePasswordRequest
	if !bindJSON(c, h.validator, &req) {
		return
	}
	user := h.currentUser(c)
	if user == nil {
		return
	}
	if !h.passwords.Verify(user.PasswordHash, req.CurrentPassword) {
		logger.LogSecurityEvent("password_change_failed", user.ID, nil)
		problem.Write(c, problem.Validation(problem.FieldError{
			Field: "currentPassword", Message: "is incorrect",
		}))
		return
	}
	hash, err := h.passwords.Hash(req.NewPassword)
	if err != nil {
		problem.Write(c, problem.Validation(problem.FieldError{Field: "newPassword", Message: err.Error()}))
		return
	}
	updated, err := h.users.SetPassword(c.Request.Context(), uuid.MustParse(user.ID), hash)
	if err != nil {
		storeError(c, "update password", "User", err)
		return
	}
	audit(c, h.audit, ActionUpdate, "user", updated.ID)
	logger.LogSecurityEvent("password_changed", updated.ID, nil)
	h.respondWithToken(c, http.StatusOK, updated)
}

// ChangeEmail changes the current user's email address after checking
// their password. Like a password change it signs out every existing
// session, and the response carries a new token for the current one.
func (h *AuthHandler) ChangeEmail(c *gin.Context) {
	var req models.ChangeEmailRequest
	if !bindJSON(c, h.validator, &req) {
		return
	}
	user := h.currentUser(c)
	if user == nil {
		return
	}
	if !h.passwords.Verify(user.PasswordHash, req.CurrentPassword) {
		logger.LogSecurityEvent("email_change_failed", user.ID, map[string]any{"reason": "incorrect_password"})
		problem.Write(c, problem.Validation(problem.FieldError{
			Field: "currentPassword", Message: "is incorrect",
		}))
		return
	}
	email := NormalizeEmail(req.NewEmail)
	if email == user.Email {
		problem.Write(c, problem.Validation(problem.FieldError{
			Field: "newEmail", Message: "must differ from the current email address",
		}))
		return
	}
	updated, err := h.users.Update(c.Request.Context(), uuid.MustParse(user.ID), store.UserUpdate{Email: &email})
	if errors.Is(err, store.ErrConflict) {
		logger.LogSecurityEvent("email_change_failed", user.ID, map[string]any{"reason": "email_taken"})
		problem.Write(c, problem.Conflict(emailTakenMessage))
		return
	}
	if err != nil {
		storeError(c, "update email", "User", err)
		return
	}
	audit(c, h.audit, ActionUpdate, "user", updated.ID)
	logger.LogSecurityEvent("email_changed", updated.ID, map[string]any{"by": updated.ID})
	h.respondWithToken(c, http.StatusOK, updated)
}

func (h *AuthHandler) respondWithToken(c *gin.Context, status int, user *models.User) {
	token, expiresAt, err := issueToken(h.tokens, user)
	if err != nil {
		internalError(c, "issue token", err)
		return
	}
	writeJSON(c, status, models.AuthResponse{Token: token, ExpiresAt: expiresAt, User: user.Info()})
}

// issueToken issues an access token carrying user's current roles and
// token version.
func issueToken(tokens TokenIssuer, user *models.User) (string, time.Time, error) {
	roles := make([]auth.Role, 0, len(user.Roles))
	for _, r := range user.Roles {
		roles = append(roles, auth.Role(r))
	}
	return tokens.Issue(auth.Principal{UserID: user.ID, Email: user.Email, Roles: roles, TokenVersion: user.TokenVersion})
}

// emailTakenMessage is the conflict detail for an email address another
// account already uses.
const emailTakenMessage = "An account with this email address already exists."

// NormalizeEmail lower-cases and trims an email address. Accounts are
// stored and looked up in this form.
func NormalizeEmail(s string) string {
	return strings.ToLower(strings.TrimSpace(s))
}

package handlers

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/go-playground/validator/v10"

	"github.com/hillmatthew2000/HealthHub/internal/auth"
	"github.com/hillmatthew2000/HealthHub/internal/models"
	"github.com/hillmatthew2000/HealthHub/internal/problem"
	"github.com/hillmatthew2000/HealthHub/internal/store"
	"github.com/hillmatthew2000/HealthHub/pkg/logger"
)

// UserHandler serves the account administration endpoints.
type UserHandler struct {
	users     UserStore
	passwords *auth.PasswordHasher
	tokens    TokenIssuer
	audit     Auditor
	paging    Paging
	validator *validator.Validate
}

// NewUserHandler returns an account administration handler. tokens issues
// a new token to administrators who change their own email address.
func NewUserHandler(users UserStore, passwords *auth.PasswordHasher, tokens TokenIssuer, audit Auditor, paging Paging) *UserHandler {
	return &UserHandler{users: users, passwords: passwords, tokens: tokens, audit: audit, paging: paging, validator: newValidator()}
}

// normalizeRoles removes duplicates and sorts roles so they are stored in
// one canonical form.
func normalizeRoles(roles []string) []string {
	out := slices.Clone(roles)
	if out == nil {
		out = []string{}
	}
	slices.Sort(out)
	return slices.Compact(out)
}

// CreateUser handles POST /users.
func (h *UserHandler) CreateUser(c *gin.Context) {
	var req models.CreateUserRequest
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
		Roles:        normalizeRoles(req.Roles),
		Active:       true,
	}
	if p, ok := auth.PrincipalFrom(c); ok {
		user.CreatedBy = p.UserID
	}
	if err := h.users.Create(c.Request.Context(), user); err != nil {
		if errors.Is(err, store.ErrConflict) {
			problem.Write(c, problem.Conflict(emailTakenMessage))
			return
		}
		internalError(c, "create user", err)
		return
	}
	audit(c, h.audit, ActionCreate, "user", user.ID)
	logger.LogSecurityEvent("user_created", user.ID, map[string]any{"roles": user.Roles, "by": user.CreatedBy})
	c.Header("Location", c.FullPath()+"/"+user.ID)
	writeJSON(c, http.StatusCreated, user.Info())
}

// roleNames returns every supported role.
func roleNames() []string {
	roles := auth.AllRoles()
	out := make([]string, len(roles))
	for i, r := range roles {
		out[i] = string(r)
	}
	return out
}

// maxUserQuery bounds the user search term, the length of an email address.
const maxUserQuery = 254

// GetUsers handles GET /users, by default in email order. q searches part
// of the email address or name, ignoring case; role and active filter.
func (h *UserHandler) GetUsers(c *gin.Context) {
	var errs queryErrors
	page, pageNo, limit := h.paging.page(c, &errs)
	f := store.UserFilter{
		Query:  c.Query("q"),
		Role:   queryEnum(c, "role", &errs, roleNames()...),
		Active: queryBool(c, "active", &errs),
		Sort:   querySort(c, &errs, store.UserSortKeys),
	}
	if len(f.Query) > maxUserQuery {
		errs.add("q", "must be at most "+strconv.Itoa(maxUserQuery)+" characters")
	}
	if errs.write(c) {
		return
	}
	users, total, err := h.users.List(c.Request.Context(), f, page)
	if err != nil {
		internalError(c, "list users", err)
		return
	}
	infos := make([]models.UserInfo, len(users))
	for i := range users {
		infos[i] = users[i].Info()
	}
	writeJSON(c, http.StatusOK, newPage(infos, pageNo, limit, total))
}

// GetUser handles GET /users/:id.
func (h *UserHandler) GetUser(c *gin.Context) {
	id, ok := pathID(c, "id", "User")
	if !ok {
		return
	}
	user, err := h.users.Get(c.Request.Context(), id)
	if err != nil {
		storeError(c, "get user", "User", err)
		return
	}
	writeJSON(c, http.StatusOK, user.Info())
}

// UpdateUser handles PATCH /users/:id: changing an account's roles or email
// address, or deactivating it. Role changes apply to new tokens; existing
// tokens keep their roles until they expire or are refreshed. An email
// change signs out every session of the account. When administrators
// change their own address the response carries a new token, so their
// current session continues.
func (h *UserHandler) UpdateUser(c *gin.Context) {
	id, ok := pathID(c, "id", "User")
	if !ok {
		return
	}
	var req models.UpdateUserRequest
	if !bindJSON(c, h.validator, &req) {
		return
	}
	if req.Roles == nil && req.Active == nil && req.Email == nil {
		problem.Write(c, problem.Validation(problem.FieldError{Field: "body", Message: "must set roles, active or email"}))
		return
	}
	ctx := c.Request.Context()
	before, err := h.users.Get(ctx, id)
	if err != nil {
		storeError(c, "get user", "User", err)
		return
	}
	upd := store.UserUpdate{Active: req.Active}
	if req.Roles != nil {
		roles := normalizeRoles(*req.Roles)
		upd.Roles = &roles
	}
	if req.Email != nil {
		email := NormalizeEmail(*req.Email)
		upd.Email = &email
	}
	user, err := h.users.Update(ctx, id, upd)
	switch {
	case errors.Is(err, store.ErrLastAdmin):
		problem.Write(c, problem.Conflict("This change would leave no active administrator."))
		return
	case errors.Is(err, store.ErrConflict):
		problem.Write(c, problem.Conflict(emailTakenMessage))
		return
	case err != nil:
		storeError(c, "update user", "User", err)
		return
	}
	audit(c, h.audit, ActionUpdate, "user", user.ID)
	p, _ := auth.PrincipalFrom(c)
	emailChanged := user.Email != before.Email
	details := map[string]any{"roles": user.Roles, "active": user.Active, "emailChanged": emailChanged}
	if p.UserID != "" {
		details["by"] = p.UserID
	}
	logger.LogSecurityEvent("user_updated", user.ID, details)
	if emailChanged {
		logger.LogSecurityEvent("email_changed", user.ID, map[string]any{"by": p.UserID})
	}

	resp := models.UpdateUserResponse{User: user.Info()}
	// The caller's own token stops working once their version moves on.
	if p.UserID == user.ID && user.Active && user.TokenVersion != p.TokenVersion {
		token, expiresAt, err := issueToken(h.tokens, user)
		if err != nil {
			internalError(c, "issue token", err)
			return
		}
		resp.Token, resp.ExpiresAt = token, &expiresAt
	}
	writeJSON(c, http.StatusOK, resp)
}

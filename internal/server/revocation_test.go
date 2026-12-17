package server_test

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hillmatthew2000/HealthHub/internal/auth"
	"github.com/hillmatthew2000/HealthHub/internal/models"
	"github.com/hillmatthew2000/HealthHub/internal/problem"
	"github.com/hillmatthew2000/HealthHub/internal/store"
)

// rejection is a 401 response with the parts that differ per request (the
// request ID and the path) removed, so two rejections can be compared.
type rejection struct {
	status    int
	challenge string
	body      []byte
}

func rejectionOf(t *testing.T, w *httptest.ResponseRecorder) rejection {
	t.Helper()
	p := decode[problem.Problem](t, w)
	body := w.Body.Bytes()
	body = bytes.ReplaceAll(body, []byte(p.RequestID), nil)
	body = bytes.ReplaceAll(body, []byte(p.Instance), nil)
	return rejection{status: w.Code, challenge: w.Header().Get("WWW-Authenticate"), body: body}
}

// Access tokens are remembered once verified. Revoking a token's account
// must still reject the token on the very next request, with the same
// response as a token that was never accepted, and other changes must
// leave a remembered token as usable as before.
func TestRememberedTokensAreRevokedImmediately(t *testing.T) {
	revocations := map[string]func(e *env, u *models.User){
		"deactivated": func(e *env, u *models.User) {
			active := false
			if _, err := e.users.Update(e.t.Context(), mustUUID(e.t, u.ID), storeUpdate(nil, &active)); err != nil {
				e.t.Fatal(err)
			}
		},
		"password changed": func(e *env, u *models.User) {
			if _, err := e.users.SetPassword(e.t.Context(), mustUUID(e.t, u.ID), "new-hash"); err != nil {
				e.t.Fatal(err)
			}
		},
		"email changed": func(e *env, u *models.User) {
			email := "changed-" + u.Email
			if _, err := e.users.Update(e.t.Context(), mustUUID(e.t, u.ID), store.UserUpdate{Email: &email}); err != nil {
				e.t.Fatal(err)
			}
		},
		"deleted": func(e *env, u *models.User) {
			e.users.mu.Lock()
			delete(e.users.byID, u.ID)
			e.users.mu.Unlock()
		},
	}
	for name, revoke := range revocations {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			u := e.addUser(strings.ReplaceAll(name, " ", "-")+"@example.org", auth.RolePractitioner)
			tok := e.token(u)
			// A token this process has never accepted, rejected in full.
			reference := rejectionOf(t, e.do(http.MethodGet, "/api/v1/auth/profile", "not.a.token", nil))

			// Use the token so it is remembered, then revoke it.
			wantUsable(t, e, tok)
			wantUsable(t, e, tok)
			revoke(e, u)
			for _, r := range []struct{ method, path string }{
				{http.MethodGet, "/api/v1/auth/profile"},
				{http.MethodGet, "/api/v1/patients"},
				{http.MethodPost, "/api/v1/auth/refresh"},
			} {
				got := rejectionOf(t, e.do(r.method, r.path, tok, nil))
				if got.status != reference.status || got.challenge != reference.challenge || !bytes.Equal(got.body, reference.body) {
					t.Errorf("%s %s after revocation: %+v\nwant %+v", r.method, r.path, got, reference)
				}
			}
		})
	}
}

// A role change does not revoke tokens: as before tokens were remembered,
// the token keeps the roles it was issued with until it is refreshed.
func TestRememberedTokensKeepTheirRolesUntilRefreshed(t *testing.T) {
	e := newEnv(t)
	e.addUser("other-admin@example.org", auth.RoleAdmin)
	u := e.addUser("roles@example.org", auth.RoleAdmin)
	tok := e.token(u)
	wantStatus(t, e.do(http.MethodGet, "/api/v1/users", tok, nil), http.StatusOK)

	roles := []string{string(auth.RolePractitioner)}
	if _, err := e.users.Update(t.Context(), mustUUID(t, u.ID), storeUpdate(&roles, nil)); err != nil {
		t.Fatal(err)
	}
	// Administrators may list accounts; practitioners may not.
	wantStatus(t, e.do(http.MethodGet, "/api/v1/users", tok, nil), http.StatusOK)
	w := e.do(http.MethodPost, "/api/v1/auth/refresh", tok, nil)
	wantStatus(t, w, http.StatusOK)
	refreshed := decode[models.AuthResponse](t, w).Token
	wantProblem(t, e.do(http.MethodGet, "/api/v1/users", refreshed, nil), http.StatusForbidden, problem.CodeForbidden)
}

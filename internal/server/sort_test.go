package server_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/hillmatthew2000/HealthHub/internal/auth"
	"github.com/hillmatthew2000/HealthHub/internal/handlers"
	"github.com/hillmatthew2000/HealthHub/internal/models"
	"github.com/hillmatthew2000/HealthHub/internal/problem"
	"github.com/hillmatthew2000/HealthHub/internal/store"
)

func TestSearchUsers(t *testing.T) {
	e := newEnv(t)
	admin := e.tokenFor(auth.RoleAdmin)
	e.addUser("rivera.nurse@example.org", auth.RoleNurse)
	e.addUser("lab@example.org", auth.RoleLabTech)

	w := e.do(http.MethodGet, "/api/v1/users?q=Rivera&role=nurse&active=true&sort=-lastLoginAt&limit=5", admin, nil)
	wantStatus(t, w, http.StatusOK)
	page := decode[handlers.PageResponse[models.UserInfo]](t, w)
	if page.Total != 1 || len(page.Data) != 1 || page.Data[0].Email != "rivera.nurse@example.org" || page.Limit != 5 {
		t.Errorf("page = %+v", page)
	}
	f := e.users.filters[len(e.users.filters)-1]
	if f.Query != "Rivera" || f.Role != "nurse" || f.Active == nil || !*f.Active ||
		f.Sort != (store.Sort{Key: "lastLoginAt", Desc: true}) {
		t.Errorf("filter = %+v", f)
	}

	// Without the new parameters the request is what the web app sends
	// today: every account, in the default order.
	w = e.do(http.MethodGet, "/api/v1/users?page=1&limit=20", admin, nil)
	wantStatus(t, w, http.StatusOK)
	if page := decode[handlers.PageResponse[models.UserInfo]](t, w); page.Total != 3 {
		t.Errorf("unfiltered page = %+v", page)
	}
	if f := e.users.filters[len(e.users.filters)-1]; f != (store.UserFilter{}) {
		t.Errorf("unfiltered filter = %+v", f)
	}

	// Searching accounts is still an administrator's job.
	wantProblem(t, e.do(http.MethodGet, "/api/v1/users?q=a", e.tokenFor(auth.RolePractitioner), nil),
		http.StatusForbidden, problem.CodeForbidden)
}

func TestSortAndSearchRejectBadQueries(t *testing.T) {
	e := newEnv(t)
	admin := e.tokenFor(auth.RoleAdmin)
	p := createPatient(e, admin)
	tests := []struct {
		path   string
		fields []string
	}{
		{"/api/v1/users?sort=password", []string{"sort"}},
		{"/api/v1/users?sort=email%3B%20DROP%20TABLE%20users", []string{"sort"}},
		{"/api/v1/users?sort=--email", []string{"sort"}},
		{"/api/v1/users?role=superuser", []string{"role"}},
		{"/api/v1/users?active=maybe", []string{"active"}},
		{"/api/v1/users?q=" + strings.Repeat("a", 255), []string{"q"}},
		{"/api/v1/patients?sort=family", []string{"sort"}},
		{"/api/v1/observations?sort=value", []string{"sort"}},
		{"/api/v1/patients/" + p.ID + "/observations?sort=createdAt", []string{"sort"}},
	}
	for _, tt := range tests {
		t.Run(tt.path, func(t *testing.T) {
			pr := wantProblem(t, e.do(http.MethodGet, tt.path, admin, nil), http.StatusBadRequest, problem.CodeInvalidRequest)
			wantFields(t, pr, tt.fields...)
		})
	}
}

func TestSortReachesTheStore(t *testing.T) {
	e := newEnv(t)
	tok := e.tokenFor(auth.RolePractitioner)
	p := createPatient(e, tok)

	wantStatus(t, e.do(http.MethodGet, "/api/v1/patients?sort=createdAt", tok, nil), http.StatusOK)
	if f := e.patients.filters[len(e.patients.filters)-1]; f.Sort != (store.Sort{Key: "createdAt"}) {
		t.Errorf("patient sort = %+v", f.Sort)
	}
	wantStatus(t, e.do(http.MethodGet, "/api/v1/patients", tok, nil), http.StatusOK)
	if f := e.patients.filters[len(e.patients.filters)-1]; f.Sort != (store.Sort{}) {
		t.Errorf("default patient sort = %+v", f.Sort)
	}

	wantStatus(t, e.do(http.MethodGet, "/api/v1/patients/"+p.ID+"/observations?sort=effectiveAt", tok, nil), http.StatusOK)
	if f := e.observations.filters[len(e.observations.filters)-1]; f.Sort != (store.Sort{Key: "effectiveAt"}) {
		t.Errorf("observation sort = %+v", f.Sort)
	}
	wantStatus(t, e.do(http.MethodGet, "/api/v1/observations?sort=-effectiveAt", tok, nil), http.StatusOK)
	if f := e.observations.filters[len(e.observations.filters)-1]; f.Sort != (store.Sort{Key: "effectiveAt", Desc: true}) {
		t.Errorf("observation sort = %+v", f.Sort)
	}
}

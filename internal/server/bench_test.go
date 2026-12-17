package server_test

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"

	"github.com/hillmatthew2000/HealthHub/internal/auth"
	"github.com/hillmatthew2000/HealthHub/internal/handlers"
	"github.com/hillmatthew2000/HealthHub/internal/models"
	"github.com/hillmatthew2000/HealthHub/internal/server"
	"github.com/hillmatthew2000/HealthHub/internal/store"
	"github.com/hillmatthew2000/HealthHub/pkg/encryption"
	"github.com/hillmatthew2000/HealthHub/pkg/logger"
)

// The HTTP benchmarks run whole requests through the router: middleware,
// authentication, the handler and JSON encoding. BenchmarkHTTP uses the
// in-memory fakes, so it measures the Go side alone; BenchmarkHTTPStore
// wires the real repositories to HEALTHHUB_TEST_DATABASE_URL and so also
// pays for the database round trips and the decryption of every row. Both
// log as production does, in JSON at info level, to a discarded writer.
// All data is invented.
//
//	go test ./internal/server -run '^$' -bench . -benchmem

// benchLogger installs a production style logger that writes nowhere.
func benchLogger(b *testing.B) {
	b.Helper()
	enc := zap.NewProductionEncoderConfig()
	enc.TimeKey = "timestamp"
	enc.EncodeTime = zapcore.ISO8601TimeEncoder
	core := zapcore.NewCore(zapcore.NewJSONEncoder(enc), zapcore.AddSync(io.Discard), zapcore.InfoLevel)
	prev := logger.GetLogger()
	logger.SetLogger(zap.New(core, zap.AddCaller(), zap.AddStacktrace(zap.ErrorLevel)))
	b.Cleanup(func() { logger.SetLogger(prev) })
}

func benchTokens(b *testing.B) *auth.TokenManager {
	b.Helper()
	tokens, err := auth.NewTokenManager(auth.TokenConfig{
		Secret: []byte(strings.Repeat("s", 32)), Issuer: "healthhub", Audience: "healthhub-api", TTL: time.Hour,
	})
	if err != nil {
		b.Fatal(err)
	}
	return tokens
}

func benchToken(b *testing.B, tokens *auth.TokenManager, u *models.User) string {
	b.Helper()
	p := auth.Principal{UserID: u.ID, Email: u.Email, TokenVersion: u.TokenVersion}
	for _, r := range u.Roles {
		p.Roles = append(p.Roles, auth.Role(r))
	}
	tok, _, err := tokens.Issue(p)
	if err != nil {
		b.Fatal(err)
	}
	return tok
}

// benchPatient and benchObservation are typical records: a patient with a
// name, birth date, phone, email and address, and a coded vital sign.
func benchPatient(i int) *models.Patient {
	d := models.NewDate(1950+i%60, time.Month(1+i%12), 1+i%28)
	return &models.Patient{
		Active: true,
		Name: []models.Name{{Use: "official", Family: fmt.Sprintf("Family%04d", i),
			Given: []string{fmt.Sprintf("Given%04d", i), "Middle"}}},
		Gender:    []string{"male", "female", "other", "unknown"}[i%4],
		BirthDate: &d,
		Telecom: []models.Contact{
			{System: "phone", Value: fmt.Sprintf("+1 555 01%02d", i%100), Use: "mobile"},
			{System: "email", Value: fmt.Sprintf("patient%04d@example.org", i)},
		},
		Address: []models.Address{{Use: "home", Line: []string{fmt.Sprintf("%d Example Street", i)},
			City: "Springfield", State: "ST", PostalCode: "00000", Country: "US"}},
	}
}

func benchObservation(patientID string, i int) *models.Observation {
	v := 60 + float64(i%40)
	return &models.Observation{
		Status: "final",
		Category: []models.Category{{Coding: []models.Coding{{
			System: "http://terminology.hl7.org/CodeSystem/observation-category", Code: "vital-signs",
		}}}},
		Code: models.CodeableConcept{Coding: []models.Coding{{
			System: "http://loinc.org", Code: "8867-4", Display: "Heart rate",
		}}},
		Subject:           models.Reference{Reference: models.PatientReferencePrefix + patientID},
		EffectiveDateTime: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC).Add(time.Duration(i) * time.Hour),
		ValueQuantity:     &models.Quantity{Value: &v, Unit: "beats/minute", System: "http://unitsofmeasure.org", Code: "/min"},
	}
}

// benchRequests are the requests both HTTP benchmarks send.
type benchRequests struct {
	router    http.Handler
	token     string
	patientID string
	obsID     string
	loginBody string
}

func (r benchRequests) run(b *testing.B) {
	get := func(path string) func() *http.Request {
		return func() *http.Request {
			req := httptest.NewRequest(http.MethodGet, path, nil)
			req.Header.Set("Authorization", "Bearer "+r.token)
			return req
		}
	}
	cases := []struct {
		name string
		req  func() *http.Request
		want int
	}{
		{"health-live", func() *http.Request { return httptest.NewRequest(http.MethodGet, "/health/live", nil) }, http.StatusOK},
		{"auth-profile", get("/api/v1/auth/profile"), http.StatusOK},
		{"patients-list-20", get("/api/v1/patients?limit=20"), http.StatusOK},
		{"patients-get", get("/api/v1/patients/" + r.patientID), http.StatusOK},
		{"observations-list-20", get("/api/v1/observations?limit=20"), http.StatusOK},
		{"patient-observations-20", get("/api/v1/patients/" + r.patientID + "/observations?limit=20"), http.StatusOK},
		{"observations-get", get("/api/v1/observations/" + r.obsID), http.StatusOK},
		{"login", func() *http.Request {
			req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", strings.NewReader(r.loginBody))
			req.Header.Set("Content-Type", "application/json")
			return req
		}, http.StatusOK},
	}
	for _, c := range cases {
		b.Run(c.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				w := httptest.NewRecorder()
				r.router.ServeHTTP(w, c.req())
				if w.Code != c.want {
					b.Fatalf("status = %d, want %d: %s", w.Code, c.want, w.Body.String())
				}
			}
		})
	}
}

func benchOptions() server.Options {
	return server.Options{Version: "bench", MaxBodyBytes: 1 << 20, RequestTimeout: 5 * time.Second}
}

func BenchmarkHTTP(b *testing.B) {
	benchLogger(b)
	ctx := context.Background()
	tokens := benchTokens(b)
	// The minimum bcrypt cost: the login case then shows the cost of
	// everything but the password hash, which dominates at real costs.
	passwords, err := auth.NewPasswordHasher(4)
	if err != nil {
		b.Fatal(err)
	}
	users, patients := newFakeUsers(), newFakePatients()
	observations := newFakeObservations(patients)
	hash, err := passwords.Hash(testPassword)
	if err != nil {
		b.Fatal(err)
	}
	u := &models.User{Email: "bench@example.org", PasswordHash: hash, FirstName: "Bench", LastName: "User",
		Active: true, Roles: []string{string(auth.RoleAdmin)}}
	if err := users.Create(ctx, u); err != nil {
		b.Fatal(err)
	}
	var reqs benchRequests
	for i := range 20 {
		p := benchPatient(i)
		if err := patients.Create(ctx, p); err != nil {
			b.Fatal(err)
		}
		reqs.patientID = p.ID
	}
	for i := range 20 {
		o := benchObservation(reqs.patientID, i)
		if err := observations.Create(ctx, o); err != nil {
			b.Fatal(err)
		}
		reqs.obsID = o.ID
	}
	router, err := server.New(benchOptions(), server.Deps{
		DB: fakePinger{}, Users: users, Patients: patients, Observations: observations,
		Tokens: tokens, Passwords: passwords, Audit: handlers.LogAuditor{},
	})
	if err != nil {
		b.Fatal(err)
	}
	reqs.router = router
	reqs.token = benchToken(b, tokens, u)
	reqs.loginBody = `{"email":"bench@example.org","password":"` + testPassword + `"}`
	reqs.run(b)
}

// testDatabaseURLEnv enables the database benchmarks, as it enables the
// store integration tests.
const testDatabaseURLEnv = "HEALTHHUB_TEST_DATABASE_URL"

// benchStore opens a pool on a fresh, migrated schema of the test database.
func benchStore(b *testing.B) *pgxpool.Pool {
	b.Helper()
	url := os.Getenv(testDatabaseURLEnv)
	if url == "" {
		b.Skipf("set %s to run the database benchmarks", testDatabaseURLEnv)
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, url)
	if err != nil {
		b.Fatal(err)
	}
	b.Cleanup(admin.Close)
	schema := "bench_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		b.Fatal(err)
	}
	b.Cleanup(func() {
		if _, err := admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			b.Errorf("drop schema: %v", err)
		}
	})
	sep := "?"
	if strings.Contains(url, "?") {
		sep = "&"
	}
	pool, err := store.Open(ctx, store.PoolConfig{URL: url + sep + "search_path=" + schema})
	if err != nil {
		b.Fatal(err)
	}
	b.Cleanup(pool.Close)
	if _, err := store.Migrate(ctx, pool); err != nil {
		b.Fatal(err)
	}
	return pool
}

func BenchmarkHTTPStore(b *testing.B) {
	pool := benchStore(b)
	benchLogger(b)
	ctx := context.Background()
	keys, err := encryption.NewKeys(bytes.Repeat([]byte{7}, encryption.KeySize))
	if err != nil {
		b.Fatal(err)
	}
	tokens := benchTokens(b)
	passwords, err := auth.NewPasswordHasher(4)
	if err != nil {
		b.Fatal(err)
	}
	users := store.NewUsers(pool)
	patients := store.NewPatients(pool, keys)
	observations := store.NewObservations(pool, keys)
	auditLog := store.NewAuditLog(pool)

	hash, err := passwords.Hash(testPassword)
	if err != nil {
		b.Fatal(err)
	}
	u := &models.User{Email: "bench@example.org", PasswordHash: hash, FirstName: "Bench", LastName: "User",
		Active: true, Roles: []string{string(auth.RoleAdmin)}}
	if err := users.Create(ctx, u); err != nil {
		b.Fatal(err)
	}
	var reqs benchRequests
	for i := range 200 {
		p := benchPatient(i)
		if err := patients.Create(ctx, p); err != nil {
			b.Fatal(err)
		}
		for j := range 10 {
			o := benchObservation(p.ID, i*10+j)
			if err := observations.Create(ctx, o); err != nil {
				b.Fatal(err)
			}
			reqs.obsID = o.ID
		}
		reqs.patientID = p.ID
	}
	if _, err := pool.Exec(ctx, "VACUUM ANALYZE"); err != nil {
		b.Fatal(err)
	}
	router, err := server.New(benchOptions(), server.Deps{
		DB: pool, Users: users, Patients: patients, Observations: observations,
		Tokens: tokens, Passwords: passwords,
		Audit: handlers.StoreAuditor{Events: auditLog}, AuditLog: auditLog,
	})
	if err != nil {
		b.Fatal(err)
	}
	reqs.router = router
	reqs.token = benchToken(b, tokens, u)
	reqs.loginBody = `{"email":"bench@example.org","password":"` + testPassword + `"}`
	reqs.run(b)
}

// BenchmarkEncodePage measures the JSON encoding of a page of 20 patients
// and of 20 observations, as the list endpoints send them.
func BenchmarkEncodePage(b *testing.B) {
	patients := make([]models.Patient, 20)
	observations := make([]models.Observation, 20)
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i := range patients {
		patients[i] = *benchPatient(i)
		patients[i].ID, patients[i].CreatedAt, patients[i].UpdatedAt = uuid.NewString(), now, now
		observations[i] = *benchObservation(uuid.NewString(), i)
		observations[i].ID, observations[i].CreatedAt, observations[i].UpdatedAt = uuid.NewString(), now, now
	}
	for _, c := range []struct {
		name string
		v    any
	}{
		{"patients-20", handlers.PageResponse[models.Patient]{Data: patients, Page: 1, Limit: 20, Total: 200, TotalPages: 10}},
		{"observations-20", handlers.PageResponse[models.Observation]{Data: observations, Page: 1, Limit: 20, Total: 200, TotalPages: 10}},
	} {
		b.Run(c.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				w := httptest.NewRecorder()
				ctx, _ := gin.CreateTestContext(w)
				ctx.JSON(http.StatusOK, c.v)
			}
		})
	}
}

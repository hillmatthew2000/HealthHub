package store

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/hillmatthew2000/HealthHub/internal/models"
	"github.com/hillmatthew2000/HealthHub/pkg/encryption"
)

// TestDatabaseURLEnv names the environment variable that enables the
// integration tests. Each test runs in a throwaway schema, which is dropped
// afterwards, so any database the URL can create schemas in will do.
const TestDatabaseURLEnv = "HEALTHHUB_TEST_DATABASE_URL"

// testDB returns a pool whose search_path points at a fresh, migrated
// schema. The test is skipped when no database is configured.
func testDB(t testing.TB) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv(TestDatabaseURLEnv)
	if url == "" {
		t.Skipf("set %s to run database integration tests", TestDatabaseURLEnv)
	}
	ctx := context.Background()

	admin, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	schema := "test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Errorf("drop schema: %v", err)
		}
	})

	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	configureSessions(cfg)
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	return pool
}

func testKeys(t testing.TB) *encryption.Keys {
	t.Helper()
	k, err := encryption.NewKeys(bytes.Repeat([]byte{7}, encryption.KeySize))
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func ptr[T any](v T) *T { return &v }

// ticker returns a clock that advances one second per call, so rows get
// distinct, ordered timestamps regardless of the platform clock resolution.
func ticker() func() time.Time {
	t := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	return func() time.Time {
		t = t.Add(time.Second)
		return t
	}
}

func createUser(t *testing.T, users *Users, email string, roles ...string) *models.User {
	t.Helper()
	u := &models.User{Email: email, PasswordHash: "hash", FirstName: "Test", LastName: "User", Roles: roles, Active: true}
	if err := users.Create(context.Background(), u); err != nil {
		t.Fatal(err)
	}
	return u
}

func newPatient(family, given string) *models.Patient {
	bd := models.NewDate(1980, time.March, 14)
	return &models.Patient{
		Active:    true,
		Gender:    "female",
		Name:      []models.Name{{Use: "official", Family: family, Given: []string{given}}},
		BirthDate: &bd,
		Telecom: []models.Contact{
			{System: "phone", Value: "+1 (555) 010-0200", Use: "mobile"},
			{System: "email", Value: strings.ToLower(given) + "@example.org", Use: "home"},
		},
		Address: []models.Address{{Use: "home", Line: []string{"1 Main Street"}, City: "Springfield"}},
	}
}

func TestMigrateIsIdempotent(t *testing.T) {
	pool := testDB(t)
	applied, err := Migrate(context.Background(), pool)
	if err != nil {
		t.Fatal(err)
	}
	if len(applied) != 0 {
		t.Errorf("second run applied %v", applied)
	}
}

func TestUsers(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	users := NewUsers(pool)

	admin := createUser(t, users, "admin@example.org", "admin")
	nurse := createUser(t, users, "nurse@example.org", "nurse")

	if err := users.Create(ctx, &models.User{Email: "nurse@example.org", PasswordHash: "x", FirstName: "a", LastName: "b"}); !errors.Is(err, ErrConflict) {
		t.Errorf("duplicate email: err = %v, want ErrConflict", err)
	}
	if err := users.Create(ctx, &models.User{Email: "bad@example.org", PasswordHash: "x", FirstName: "a", LastName: "b", Roles: []string{"superuser"}}); err == nil {
		t.Error("unknown role accepted by the database")
	}

	got, err := users.GetByEmail(ctx, "nurse@example.org")
	if err != nil {
		t.Fatal(err)
	}
	if got.ID != nurse.ID || len(got.Roles) != 1 || got.Roles[0] != "nurse" {
		t.Errorf("GetByEmail = %+v", got)
	}
	if _, err := users.Get(ctx, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Errorf("missing user: err = %v", err)
	}
	// TokenState agrees with Get as the account changes below.
	tokenState := func(step string) {
		t.Helper()
		id := uuid.MustParse(nurse.ID)
		u, err := users.Get(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		active, version, err := users.TokenState(ctx, id)
		if err != nil || active != u.Active || version != u.TokenVersion {
			t.Errorf("%s: TokenState = %v, %d, %v; Get has %v, %d", step, active, version, err, u.Active, u.TokenVersion)
		}
	}
	tokenState("new account")
	if _, _, err := users.TokenState(ctx, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Errorf("TokenState of a missing user: err = %v", err)
	}

	id := uuid.MustParse(nurse.ID)
	updated, err := users.Update(ctx, id, UserUpdate{Roles: &[]string{"practitioner", "nurse"}})
	if err != nil {
		t.Fatal(err)
	}
	if !updated.Active || len(updated.Roles) != 2 {
		t.Errorf("Update roles = %+v", updated)
	}
	updated, err = users.Update(ctx, id, UserUpdate{Active: ptr(false)})
	if err != nil {
		t.Fatal(err)
	}
	if updated.Active || len(updated.Roles) != 2 {
		t.Errorf("Update active = %+v", updated)
	}
	tokenState("deactivated")

	if nurse.TokenVersion != 1 || updated.TokenVersion != 1 {
		t.Errorf("token versions = %d, %d; want 1 for new accounts and role changes", nurse.TokenVersion, updated.TokenVersion)
	}
	updated, err = users.SetPassword(ctx, id, "new-hash")
	if err != nil {
		t.Fatal(err)
	}
	if updated.PasswordHash != "new-hash" || updated.TokenVersion != 2 {
		t.Errorf("SetPassword = %+v, want the new hash and token version 2", updated)
	}
	tokenState("password changed")
	if _, err := users.SetPassword(ctx, uuid.New(), "x"); !errors.Is(err, ErrNotFound) {
		t.Errorf("SetPassword of a missing user: err = %v", err)
	}

	// An email change bumps the token version; keeping the same address
	// does not.
	email := "nurse.two@example.org"
	updated, err = users.Update(ctx, id, UserUpdate{Email: &email})
	if err != nil {
		t.Fatal(err)
	}
	if updated.Email != email || updated.TokenVersion != 3 {
		t.Errorf("Update email = %+v", updated)
	}
	updated, err = users.Update(ctx, id, UserUpdate{Email: &email})
	if err != nil || updated.TokenVersion != 3 {
		t.Errorf("Update to the same email: %+v, %v; want token version 3", updated, err)
	}
	taken := "admin@example.org"
	if _, err := users.Update(ctx, id, UserUpdate{Email: &taken}); !errors.Is(err, ErrConflict) {
		t.Errorf("Update to a taken email: err = %v, want ErrConflict", err)
	}
	upper := "Nurse@Example.org"
	if _, err := users.Update(ctx, id, UserUpdate{Email: &upper}); err == nil {
		t.Error("the database accepted an email address that is not lower case")
	}
	if err := users.RecordLogin(ctx, uuid.MustParse(admin.ID)); err != nil {
		t.Fatal(err)
	}
	if got, _ := users.Get(ctx, uuid.MustParse(admin.ID)); got.LastLoginAt == nil {
		t.Error("last login not recorded")
	}

	n, err := users.CountAdmins(ctx)
	if err != nil || n != 1 {
		t.Errorf("CountAdmins = %d, %v", n, err)
	}
	list, total, err := users.List(ctx, UserFilter{}, Page{Limit: 1})
	if err != nil {
		t.Fatal(err)
	}
	if total != 2 || len(list) != 1 || list[0].Email != "admin@example.org" {
		t.Errorf("List = %d %+v", total, list)
	}
}

func TestPatientsAreEncryptedAtRest(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	patients := NewPatients(pool, testKeys(t))

	p := newPatient("Okonkwo", "Adaeze")
	if err := patients.Create(ctx, p); err != nil {
		t.Fatal(err)
	}

	var raw []byte
	if err := pool.QueryRow(ctx, "SELECT resource FROM patients WHERE id = $1", p.ID).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{"Okonkwo", "Adaeze", "1980-03-14", "555", "Springfield"} {
		if bytes.Contains(raw, []byte(secret)) {
			t.Errorf("stored resource contains %q in plain text", secret)
		}
	}

	// A ciphertext moved to another row must not decrypt.
	other := newPatient("Other", "Person")
	if err := patients.Create(ctx, other); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "UPDATE patients SET resource = $1 WHERE id = $2", raw, other.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := patients.Get(ctx, uuid.MustParse(other.ID)); !errors.Is(err, encryption.ErrDecrypt) {
		t.Errorf("swapped ciphertext: err = %v, want ErrDecrypt", err)
	}
}

func TestPatientsCRUDAndSearch(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	users := NewUsers(pool)
	patients := NewPatients(pool, testKeys(t))
	patients.now = ticker()
	author := createUser(t, users, "doc@example.org", "practitioner")

	ada := newPatient("Van der Berg", "Ada")
	ada.CreatedBy = author.ID
	if err := patients.Create(ctx, ada); err != nil {
		t.Fatal(err)
	}
	bob := newPatient("Smith", "Bob")
	bob.Gender = "male"
	bob.BirthDate = ptr(models.NewDate(1975, time.July, 1))
	if err := patients.Create(ctx, bob); err != nil {
		t.Fatal(err)
	}

	got, err := patients.Get(ctx, uuid.MustParse(ada.ID))
	if err != nil {
		t.Fatal(err)
	}
	if got.FullName() != "Ada Van der Berg" || got.BirthDate.String() != "1980-03-14" ||
		got.CreatedBy != author.ID || len(got.Address) != 1 {
		t.Errorf("Get = %+v", got)
	}

	tests := []struct {
		name   string
		filter PatientFilter
		want   []string
	}{
		{"all", PatientFilter{}, []string{bob.ID, ada.ID}},
		{"family ignores case and spacing", PatientFilter{Family: "  van DER berg"}, []string{ada.ID}},
		{"family is exact", PatientFilter{Family: "Berg"}, nil},
		{"birth date", PatientFilter{BirthDate: ptr(models.NewDate(1975, time.July, 1))}, []string{bob.ID}},
		{"phone in another format", PatientFilter{Telecom: "+15550100200"}, []string{bob.ID, ada.ID}},
		{"email ignores case", PatientFilter{Telecom: "ADA@example.org"}, []string{ada.ID}},
		{"gender", PatientFilter{Gender: "male"}, []string{bob.ID}},
		{"inactive", PatientFilter{Active: ptr(false)}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			list, total, err := patients.List(ctx, tt.filter, Page{Limit: 10})
			if err != nil {
				t.Fatal(err)
			}
			if total != len(tt.want) || len(list) != len(tt.want) {
				t.Fatalf("got %d (total %d), want %d", len(list), total, len(tt.want))
			}
			for i, id := range tt.want {
				if list[i].ID != id {
					t.Errorf("result %d = %s, want %s", i, list[i].ID, id)
				}
			}
		})
	}

	page, total, err := patients.List(ctx, PatientFilter{}, Page{Limit: 1, Offset: 1})
	if err != nil || total != 2 || len(page) != 1 || page[0].ID != ada.ID {
		t.Errorf("second page = %v %d %v", page, total, err)
	}

	ada.Name[0].Family = "Okafor"
	ada.Active = false
	if err := patients.Update(ctx, ada); err != nil {
		t.Fatal(err)
	}
	if ada.CreatedBy != author.ID {
		t.Errorf("Update lost createdBy: %q", ada.CreatedBy)
	}
	if list, _, _ := patients.List(ctx, PatientFilter{Family: "okafor", Active: ptr(false)}, Page{Limit: 10}); len(list) != 1 {
		t.Errorf("search after update found %d", len(list))
	}
	if list, _, _ := patients.List(ctx, PatientFilter{Family: "Van der Berg"}, Page{Limit: 10}); len(list) != 0 {
		t.Errorf("stale index still matches %d", len(list))
	}

	missing := newPatient("x", "y")
	missing.ID = uuid.NewString()
	if err := patients.Update(ctx, missing); !errors.Is(err, ErrNotFound) {
		t.Errorf("update missing: err = %v", err)
	}
	if err := patients.Delete(ctx, uuid.MustParse(bob.ID)); err != nil {
		t.Fatal(err)
	}
	if err := patients.Delete(ctx, uuid.MustParse(bob.ID)); !errors.Is(err, ErrNotFound) {
		t.Errorf("second delete: err = %v", err)
	}
}

func newObservation(patientID, code string, at time.Time) *models.Observation {
	return &models.Observation{
		Status:   "final",
		Category: []models.Category{{Coding: []models.Coding{{System: "http://terminology.hl7.org/CodeSystem/observation-category", Code: "laboratory"}}}},
		Code: models.CodeableConcept{
			Coding: []models.Coding{{System: "http://loinc.org", Code: code, Display: "Glucose"}},
		},
		Subject:           models.Reference{Reference: "Patient/" + patientID},
		EffectiveDateTime: at,
		ValueQuantity:     &models.Quantity{Value: ptr(5.4), Unit: "mmol/L"},
	}
}

func TestObservations(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	keys := testKeys(t)
	patients := NewPatients(pool, keys)
	observations := NewObservations(pool, keys)

	p := newPatient("Doe", "Jane")
	if err := patients.Create(ctx, p); err != nil {
		t.Fatal(err)
	}
	other := newPatient("Roe", "Rich")
	if err := patients.Create(ctx, other); err != nil {
		t.Fatal(err)
	}

	if err := observations.Create(ctx, newObservation(uuid.NewString(), "2339-0", time.Now())); !errors.Is(err, ErrInvalidReference) {
		t.Errorf("unknown patient: err = %v, want ErrInvalidReference", err)
	}
	bad := newObservation(p.ID, "2339-0", time.Now())
	bad.Subject.Reference = "Practitioner/" + p.ID
	if err := observations.Create(ctx, bad); !errors.Is(err, ErrInvalidReference) {
		t.Errorf("non-patient subject: err = %v", err)
	}

	day := time.Date(2026, 1, 10, 9, 0, 0, 0, time.UTC)
	o1 := newObservation(p.ID, "2339-0", day)
	o2 := newObservation(p.ID, "718-7", day.Add(24*time.Hour))
	o2.Category[0].Coding[0].Code = "vital-signs"
	o3 := newObservation(other.ID, "2339-0", day.Add(48*time.Hour))
	for _, o := range []*models.Observation{o1, o2, o3} {
		if err := observations.Create(ctx, o); err != nil {
			t.Fatal(err)
		}
	}

	var raw []byte
	if err := pool.QueryRow(ctx, "SELECT resource FROM observations WHERE id = $1", o1.ID).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("mmol")) || bytes.Contains(raw, []byte("2339-0")) {
		t.Error("observation stored in plain text")
	}

	got, err := observations.Get(ctx, uuid.MustParse(o1.ID))
	if err != nil {
		t.Fatal(err)
	}
	if got.Subject.Reference != "Patient/"+p.ID || got.ValueQuantity == nil || got.ValueQuantity.Value == nil || *got.ValueQuantity.Value != 5.4 {
		t.Errorf("Get = %+v", got)
	}

	pid := uuid.MustParse(p.ID)
	from, to := day.Add(12*time.Hour), day.Add(36*time.Hour)
	tests := []struct {
		name   string
		filter ObservationFilter
		want   []string
	}{
		{"all, newest first", ObservationFilter{}, []string{o3.ID, o2.ID, o1.ID}},
		{"patient", ObservationFilter{PatientID: &pid}, []string{o2.ID, o1.ID}},
		// Within a patient the array filters are written differently.
		{"patient and category", ObservationFilter{PatientID: &pid, Category: " Vital-Signs"}, []string{o2.ID}},
		{"patient and bare code", ObservationFilter{PatientID: &pid, Code: "2339-0"}, []string{o1.ID}},
		{"patient and system code", ObservationFilter{PatientID: &pid, Code: "http://loinc.org|718-7"}, []string{o2.ID}},
		{"patient, no match", ObservationFilter{PatientID: &pid, Category: "laboratory", Code: "718-7"}, nil},
		{"bare code", ObservationFilter{Code: "2339-0"}, []string{o3.ID, o1.ID}},
		{"system and code", ObservationFilter{Code: "http://loinc.org|718-7"}, []string{o2.ID}},
		{"category", ObservationFilter{Category: "Vital-Signs"}, []string{o2.ID}},
		{"date range", ObservationFilter{From: &from, To: &to}, []string{o2.ID}},
		{"status", ObservationFilter{Status: "preliminary"}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			list, total, err := observations.List(ctx, tt.filter, Page{Limit: 10})
			if err != nil {
				t.Fatal(err)
			}
			if total != len(tt.want) || len(list) != len(tt.want) {
				t.Fatalf("got %d (total %d), want %d", len(list), total, len(tt.want))
			}
			for i, id := range tt.want {
				if list[i].ID != id {
					t.Errorf("result %d = %s, want %s", i, list[i].ID, id)
				}
			}
		})
	}

	o1.Status = "amended"
	o1.Subject.Reference = "Patient/" + other.ID
	if err := observations.Update(ctx, o1); err != nil {
		t.Fatal(err)
	}
	if got, _ := observations.Get(ctx, uuid.MustParse(o1.ID)); got.Status != "amended" || got.Subject.Reference != "Patient/"+other.ID {
		t.Errorf("after update = %+v", got)
	}

	// Deleting a patient removes the patient's observations.
	if err := patients.Delete(ctx, uuid.MustParse(other.ID)); err != nil {
		t.Fatal(err)
	}
	if _, err := observations.Get(ctx, uuid.MustParse(o3.ID)); !errors.Is(err, ErrNotFound) {
		t.Errorf("observation survived patient delete: %v", err)
	}
	if err := observations.Delete(ctx, uuid.MustParse(o2.ID)); err != nil {
		t.Fatal(err)
	}
	if err := observations.Delete(ctx, uuid.MustParse(o2.ID)); !errors.Is(err, ErrNotFound) {
		t.Errorf("second delete: err = %v", err)
	}
}

func TestMigrateMovesLegacyTablesAside(t *testing.T) {
	url := os.Getenv(TestDatabaseURLEnv)
	if url == "" {
		t.Skipf("set %s to run database integration tests", TestDatabaseURLEnv)
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()

	schema := "test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := admin.Exec(ctx, fmt.Sprintf(
		"CREATE SCHEMA %s; CREATE TABLE %s.users (id text PRIMARY KEY, email text, password text)", schema, schema)); err != nil {
		t.Fatal(err)
	}
	defer func() {
		_, _ = admin.Exec(context.Background(), fmt.Sprintf("DROP SCHEMA %s CASCADE; DROP TABLE IF EXISTS legacy.users", schema))
	}()

	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	cfg.AfterConnect = func(_ context.Context, conn *pgx.Conn) error {
		scanTimesInUTC(conn)
		return nil
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	var moved, created bool
	if err := pool.QueryRow(ctx, "SELECT to_regclass('legacy.users') IS NOT NULL, to_regclass($1) IS NOT NULL",
		schema+".users").Scan(&moved, &created); err != nil {
		t.Fatal(err)
	}
	if !moved || !created {
		t.Errorf("legacy table moved = %v, new table created = %v", moved, created)
	}
}

func TestSessionsPlanWithParameterValues(t *testing.T) {
	pool := testDB(t)
	var mode string
	if err := pool.QueryRow(context.Background(), "SHOW plan_cache_mode").Scan(&mode); err != nil {
		t.Fatal(err)
	}
	if mode != "force_custom_plan" {
		t.Errorf("plan_cache_mode = %q, want force_custom_plan", mode)
	}
}

// TestListIndexesMigrationIsAdditive replays migration 4 on a database
// that already holds data, as on the live database, and checks that it
// only adds valid indexes and can run again.
func TestListIndexesMigrationIsAdditive(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	keys := testKeys(t)
	patients, observations := NewPatients(pool, keys), NewObservations(pool, keys)
	audit := NewAuditLog(pool)
	indexes := []string{"observations_status_effective_idx", "audit_log_resource_type_occurred_idx", "patients_active_created_idx"}

	// Back to version 3.
	for _, ix := range indexes {
		if _, err := pool.Exec(ctx, "DROP INDEX "+ix); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := pool.Exec(ctx, "DELETE FROM schema_migrations WHERE version = 4"); err != nil {
		t.Fatal(err)
	}

	p := newPatient("Doe", "Jane")
	if err := patients.Create(ctx, p); err != nil {
		t.Fatal(err)
	}
	o := newObservation(p.ID, "2339-0", time.Date(2026, 1, 10, 9, 0, 0, 0, time.UTC))
	if err := observations.Create(ctx, o); err != nil {
		t.Fatal(err)
	}
	if err := audit.Append(ctx, models.AuditEvent{Action: "read", ResourceType: "patient", ResourceIDs: []string{p.ID}}); err != nil {
		t.Fatal(err)
	}
	snapshot := func() string {
		var s string
		err := pool.QueryRow(ctx, `SELECT
			(SELECT string_agg(md5(t::text), ',' ORDER BY id) FROM patients t) ||
			(SELECT string_agg(md5(t::text), ',' ORDER BY id) FROM observations t) ||
			(SELECT string_agg(md5(t::text), ',' ORDER BY id) FROM audit_log t)`).Scan(&s)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	before := snapshot()

	applied, err := Migrate(ctx, pool)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(applied, []int64{4}) {
		t.Fatalf("applied %v, want [4]", applied)
	}
	if after := snapshot(); after != before {
		t.Error("the migration changed stored rows")
	}
	for _, ix := range indexes {
		var valid bool
		err := pool.QueryRow(ctx, `SELECT i.indisvalid FROM pg_index i WHERE i.indexrelid = to_regclass($1)`, ix).Scan(&valid)
		if err != nil || !valid {
			t.Errorf("index %s: valid = %v, %v", ix, valid, err)
		}
	}

	// IF NOT EXISTS: running it again over existing indexes is harmless.
	if _, err := pool.Exec(ctx, "DELETE FROM schema_migrations WHERE version = 4"); err != nil {
		t.Fatal(err)
	}
	if applied, err := Migrate(ctx, pool); err != nil || !slices.Equal(applied, []int64{4}) {
		t.Errorf("second run: applied %v, %v", applied, err)
	}
}

// TestListsShareOneRoundTrip covers the batched count and page queries:
// pages past the end, a row that fails to decrypt part way through a
// page, and lists inside a transaction.
func TestListsShareOneRoundTrip(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	keys := testKeys(t)
	patients := NewPatients(pool, keys)
	patients.now = ticker()
	var ids []string
	for i := range 3 {
		p := newPatient(fmt.Sprintf("Family%d", i), "Given")
		if err := patients.Create(ctx, p); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, p.ID)
	}

	// Past the end: no rows, but the total is still reported.
	list, total, err := patients.List(ctx, PatientFilter{}, Page{Limit: 10, Offset: 30})
	if err != nil || total != 3 || list == nil || len(list) != 0 {
		t.Errorf("past the end = %v %d %v", list, total, err)
	}

	// Inside a transaction.
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		list, total, err := NewPatients(tx, keys).List(ctx, PatientFilter{}, Page{Limit: 2})
		if err != nil {
			return err
		}
		if total != 3 || len(list) != 2 || list[0].ID != ids[2] {
			t.Errorf("in a transaction = %d %d", total, len(list))
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	// A ciphertext that does not open fails the list, and the connection
	// goes back to the pool in a usable state.
	if _, err := pool.Exec(ctx, "UPDATE patients SET resource = $2 WHERE id = $1", ids[1], []byte{0}); err != nil {
		t.Fatal(err)
	}
	for range 2 * int(pool.Config().MaxConns) {
		if _, _, err := patients.List(ctx, PatientFilter{}, Page{Limit: 10}); err == nil {
			t.Fatal("a corrupt row did not fail the list")
		}
	}
	if list, total, err := patients.List(ctx, PatientFilter{}, Page{Limit: 1}); err != nil || total != 3 || list[0].ID != ids[2] {
		t.Errorf("after a failed list = %v %d %v", list, total, err)
	}

	// A count that fails reports the error rather than an empty page.
	var w where
	w.add("no_such_column = $%d", 1)
	if _, _, err := countAndList(ctx, pool, "SELECT count(*) FROM patients"+w.sql(), w.args,
		"SELECT 1", nil, func(pgx.Rows) (int, error) { return 0, nil }); err == nil {
		t.Error("a failing count returned no error")
	}
}

func TestObservationZeroValueSurvivesEncryption(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	keys := testKeys(t)
	patients, observations := NewPatients(pool, keys), NewObservations(pool, keys)
	p := newPatient("Doe", "Jane")
	if err := patients.Create(ctx, p); err != nil {
		t.Fatal(err)
	}
	o := newObservation(p.ID, "2339-0", time.Date(2026, 1, 10, 9, 0, 0, 0, time.UTC))
	o.ValueQuantity.Value = ptr(0.0)
	if err := observations.Create(ctx, o); err != nil {
		t.Fatal(err)
	}
	got, err := observations.Get(ctx, uuid.MustParse(o.ID))
	if err != nil {
		t.Fatal(err)
	}
	if got.ValueQuantity == nil || got.ValueQuantity.Value == nil || *got.ValueQuantity.Value != 0 {
		t.Errorf("stored zero came back as %+v", got.ValueQuantity)
	}
}

func TestLatestObservations(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	keys := testKeys(t)
	patients, observations := NewPatients(pool, keys), NewObservations(pool, keys)
	p, other := newPatient("Doe", "Jane"), newPatient("Roe", "Rich")
	for _, x := range []*models.Patient{p, other} {
		if err := patients.Create(ctx, x); err != nil {
			t.Fatal(err)
		}
	}
	day := time.Date(2026, 1, 10, 9, 0, 0, 0, time.UTC)
	at := func(h int) time.Time { return day.Add(time.Duration(h) * time.Hour) }
	vital := func(patientID, code string, h int) *models.Observation {
		o := newObservation(patientID, code, at(h))
		o.Category[0].Coding[0].Code = "vital-signs"
		return o
	}
	hr1, sys, hr3 := vital(p.ID, "8867-4", 1), vital(p.ID, "8480-6", 2), vital(p.ID, "8867-4", 3)
	hrError := vital(p.ID, "8867-4", 4)
	hrError.Status = "entered-in-error"
	glucose := newObservation(p.ID, "2339-0", at(5))
	textOnly := vital(p.ID, "", 6)
	textOnly.Code = models.CodeableConcept{Text: "Pulse, felt by hand"}
	otherHR := vital(other.ID, "8867-4", 7)
	for _, o := range []*models.Observation{hr1, sys, hr3, hrError, glucose, textOnly, otherHR} {
		if err := observations.Create(ctx, o); err != nil {
			t.Fatal(err)
		}
	}

	pid := uuid.MustParse(p.ID)
	tests := []struct {
		name string
		f    LatestFilter
		want []string
	}{
		{"every code, newest first", LatestFilter{}, []string{glucose.ID, hr3.ID, sys.ID}},
		{"category", LatestFilter{Category: "Vital-Signs"}, []string{hr3.ID, sys.ID}},
		{"system and code", LatestFilter{Codes: []string{"http://loinc.org|8867-4"}}, []string{hr3.ID}},
		{"bare codes", LatestFilter{Codes: []string{"8867-4", " 8480-6 ", "0000-0"}}, []string{hr3.ID, sys.ID}},
		{"one status", LatestFilter{Status: "entered-in-error"}, []string{hrError.ID}},
		{"limit", LatestFilter{Limit: 1}, []string{glucose.ID}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.f.PatientID = pid
			if tt.f.Limit == 0 {
				tt.f.Limit = 100
			}
			got, err := observations.Latest(ctx, tt.f)
			if err != nil {
				t.Fatal(err)
			}
			ids := make([]string, len(got))
			for i := range got {
				ids[i] = got[i].ID
			}
			if !slices.Equal(ids, tt.want) {
				t.Errorf("got %v, want %v", ids, tt.want)
			}
		})
	}
	got, err := observations.Latest(ctx, LatestFilter{PatientID: pid, Codes: []string{"2339-0"}, Limit: 10})
	if err != nil || len(got) != 1 || got[0].ValueQuantity == nil || got[0].Subject.Reference != "Patient/"+p.ID {
		t.Errorf("decoded latest = %+v, %v", got, err)
	}

	// Readings at the same time: the one the list shows first wins.
	a, b := vital(other.ID, "9279-1", 9), vital(other.ID, "9279-1", 9)
	for _, o := range []*models.Observation{a, b} {
		if err := observations.Create(ctx, o); err != nil {
			t.Fatal(err)
		}
	}
	oid := uuid.MustParse(other.ID)
	list, _, err := observations.List(ctx, ObservationFilter{PatientID: &oid, Code: "9279-1"}, Page{Limit: 1})
	if err != nil {
		t.Fatal(err)
	}
	latest, err := observations.Latest(ctx, LatestFilter{PatientID: oid, Codes: []string{"9279-1"}, Limit: 10})
	if err != nil || len(latest) != 1 || latest[0].ID != list[0].ID {
		t.Errorf("tie: latest %+v, list shows %s first (%v)", latest, list[0].ID, err)
	}

	none, err := observations.Latest(ctx, LatestFilter{PatientID: uuid.New(), Limit: 10})
	if err != nil || none == nil || len(none) != 0 {
		t.Errorf("unknown patient = %v, %v", none, err)
	}
}

func TestUserSearchFiltersAndSort(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	users := NewUsers(pool)
	users.now = ticker()
	mk := func(email, first, last string, active bool, roles ...string) *models.User {
		u := &models.User{Email: email, PasswordHash: "hash", FirstName: first, LastName: last, Roles: roles, Active: active}
		if err := users.Create(ctx, u); err != nil {
			t.Fatal(err)
		}
		return u
	}
	ana := mk("ana@example.org", "Ana", "Rivera", true, "nurse")
	bob := mk("bob_smith@example.org", "Bob", "Smith", true, "admin", "practitioner")
	cy := mk("cy@clinic.test", "Cy", "Abbott", false, "nurse")
	for _, u := range []*models.User{bob, ana} {
		if err := users.RecordLogin(ctx, uuid.MustParse(u.ID)); err != nil {
			t.Fatal(err)
		}
	}

	tests := []struct {
		name string
		f    UserFilter
		want []*models.User
	}{
		{"default: email order", UserFilter{}, []*models.User{ana, bob, cy}},
		{"email part, any case", UserFilter{Query: "EXAMPLE.org"}, []*models.User{ana, bob}},
		{"last name", UserFilter{Query: " rivera "}, []*models.User{ana}},
		{"first name", UserFilter{Query: "cy"}, []*models.User{cy}},
		{"underscore is literal", UserFilter{Query: "_"}, []*models.User{bob}},
		{"percent is literal", UserFilter{Query: "%"}, nil},
		{"backslash is literal", UserFilter{Query: `\`}, nil},
		{"role", UserFilter{Role: "nurse"}, []*models.User{ana, cy}},
		{"active", UserFilter{Active: ptr(false)}, []*models.User{cy}},
		{"combined", UserFilter{Query: "a", Role: "nurse", Active: ptr(true)}, []*models.User{ana}},
		{"last name order", UserFilter{Sort: Sort{Key: "lastName"}}, []*models.User{cy, ana, bob}},
		{"first name, descending", UserFilter{Sort: Sort{Key: "firstName", Desc: true}}, []*models.User{cy, bob, ana}},
		{"newest first", UserFilter{Sort: Sort{Key: "createdAt", Desc: true}}, []*models.User{cy, bob, ana}},
		{"email, descending", UserFilter{Sort: Sort{Key: "email", Desc: true}}, []*models.User{cy, bob, ana}},
		// Accounts that never signed in come last either way.
		{"last login, descending", UserFilter{Sort: Sort{Key: "lastLoginAt", Desc: true}}, []*models.User{ana, bob, cy}},
		{"last login", UserFilter{Sort: Sort{Key: "lastLoginAt"}}, []*models.User{bob, ana, cy}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			list, total, err := users.List(ctx, tt.f, Page{Limit: 10})
			if err != nil {
				t.Fatal(err)
			}
			var got, want []string
			for _, u := range list {
				got = append(got, u.Email)
			}
			for _, u := range tt.want {
				want = append(want, u.Email)
			}
			if total != len(tt.want) || !slices.Equal(got, want) {
				t.Errorf("got %v (total %d), want %v", got, total, want)
			}
		})
	}

	second, total, err := users.List(ctx, UserFilter{Sort: Sort{Key: "lastName"}}, Page{Limit: 1, Offset: 1})
	if err != nil || total != 3 || len(second) != 1 || second[0].ID != ana.ID {
		t.Errorf("second page = %v %d %v", second, total, err)
	}
	if _, _, err := users.List(ctx, UserFilter{Sort: Sort{Key: "password_hash"}}, Page{Limit: 1}); !errors.Is(err, ErrUnknownSortKey) {
		t.Errorf("unknown sort key: err = %v", err)
	}
}

func TestPatientAndObservationSort(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	keys := testKeys(t)
	patients, observations := NewPatients(pool, keys), NewObservations(pool, keys)
	patients.now = ticker()
	var ids []string
	for i := range 3 {
		p := newPatient(fmt.Sprintf("Family%d", i), "Given")
		if err := patients.Create(ctx, p); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, p.ID)
	}
	listIDs := func(f PatientFilter) []string {
		list, _, err := patients.List(ctx, f, Page{Limit: 10})
		if err != nil {
			t.Fatal(err)
		}
		out := make([]string, len(list))
		for i := range list {
			out[i] = list[i].ID
		}
		return out
	}
	newest := []string{ids[2], ids[1], ids[0]}
	if got := listIDs(PatientFilter{}); !slices.Equal(got, newest) {
		t.Errorf("default order = %v", got)
	}
	if got := listIDs(PatientFilter{Sort: Sort{Key: "createdAt", Desc: true}}); !slices.Equal(got, newest) {
		t.Errorf("-createdAt = %v", got)
	}
	if got := listIDs(PatientFilter{Sort: Sort{Key: "createdAt"}}); !slices.Equal(got, ids) {
		t.Errorf("createdAt = %v", got)
	}
	if _, _, err := patients.List(ctx, PatientFilter{Sort: Sort{Key: "family"}}, Page{Limit: 1}); !errors.Is(err, ErrUnknownSortKey) {
		t.Errorf("patients sorted by an encrypted field: err = %v", err)
	}

	day := time.Date(2026, 1, 10, 9, 0, 0, 0, time.UTC)
	var obs []string
	for i := range 3 {
		o := newObservation(ids[0], "2339-0", day.Add(time.Duration(i)*time.Hour))
		if err := observations.Create(ctx, o); err != nil {
			t.Fatal(err)
		}
		obs = append(obs, o.ID)
	}
	pid := uuid.MustParse(ids[0])
	list, total, err := observations.List(ctx, ObservationFilter{PatientID: &pid, Sort: Sort{Key: "effectiveAt"}}, Page{Limit: 2})
	if err != nil || total != 3 || len(list) != 2 || list[0].ID != obs[0] || list[1].ID != obs[1] {
		t.Errorf("oldest first = %v %d %v", list, total, err)
	}
	list, _, err = observations.List(ctx, ObservationFilter{PatientID: &pid}, Page{Limit: 1})
	if err != nil || list[0].ID != obs[2] {
		t.Errorf("default order = %v %v", list, err)
	}
	if _, _, err := observations.List(ctx, ObservationFilter{Sort: Sort{Key: "value"}}, Page{Limit: 1}); !errors.Is(err, ErrUnknownSortKey) {
		t.Errorf("observations sorted by an encrypted field: err = %v", err)
	}
}

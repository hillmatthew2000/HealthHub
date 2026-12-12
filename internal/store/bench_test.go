package store

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/netip"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/hillmatthew2000/HealthHub/internal/models"
)

// The benchmarks run the repositories' hot read paths against a seeded
// throwaway schema, so they need HEALTHHUB_TEST_DATABASE_URL like the
// integration tests. All data is invented.
//
//	go test ./internal/store -run '^$' -bench . -benchtime 200x
const (
	benchPatients       = 2000
	benchObsPerPatient  = 50
	benchAuditEvents    = 200_000
	benchUsers          = 40
	benchSeedBatch      = 5000
	benchVitalsPageSize = 50
)

// vital and laboratory codes the fixture records, LOINC.
var (
	benchVitalCodes = []string{"8867-4", "8480-6", "8462-4", "8310-5", "9279-1", "59408-5", "29463-7"}
	benchLabCodes   = []string{"2339-0", "718-7", "2160-0"}
)

type benchFixture struct {
	pool         *pgxpool.Pool
	patients     *Patients
	observations *Observations
	users        *Users
	audit        *AuditLog
	patientIDs   []uuid.UUID
	actorIDs     []uuid.UUID
}

func seedBench(b *testing.B) *benchFixture {
	b.Helper()
	pool := testDB(b)
	keys := testKeys(b)
	ctx := context.Background()
	f := &benchFixture{
		pool:         pool,
		patients:     NewPatients(pool, keys),
		observations: NewObservations(pool, keys),
		users:        NewUsers(pool),
		audit:        NewAuditLog(pool),
	}
	rng := rand.New(rand.NewPCG(1, 2))
	start := time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC)

	for i := range benchUsers {
		role := []string{"admin", "practitioner", "nurse", "lab-tech"}[i%4]
		u := &models.User{
			Email: fmt.Sprintf("staff%03d@example.org", i), PasswordHash: "hash",
			FirstName: "Staff", LastName: fmt.Sprintf("Member%03d", i), Roles: []string{role}, Active: i%10 != 0,
		}
		if err := f.users.Create(ctx, u); err != nil {
			b.Fatal(err)
		}
		f.actorIDs = append(f.actorIDs, uuid.MustParse(u.ID))
	}

	var patientRows [][]any
	for i := range benchPatients {
		id := uuid.New()
		p := newPatient(fmt.Sprintf("Family%04d", i), fmt.Sprintf("Given%04d", i))
		p.Active = i%5 != 0
		p.Gender = []string{"male", "female", "other", "unknown"}[i%4]
		sealed, err := f.patients.phi.seal(patientsTable, id.String(), patientBody(p))
		if err != nil {
			b.Fatal(err)
		}
		ix := f.patients.indexes(p)
		at := start.Add(time.Duration(i) * time.Hour)
		patientRows = append(patientRows, []any{id, p.Active, p.Gender, sealed, ix.family, ix.birthDate, ix.telecom, at, at})
		f.patientIDs = append(f.patientIDs, id)
	}
	copyRows(b, pool, "patients", []string{"id", "active", "gender", "resource", "family_bidx", "birthdate_bidx",
		"telecom_bidx", "created_at", "updated_at"}, patientRows)

	var obsRows [][]any
	flush := func() {
		copyRows(b, pool, "observations", []string{"id", "patient_id", "status", "category", "code_bidx",
			"effective_at", "resource", "created_at", "updated_at"}, obsRows)
		obsRows = obsRows[:0]
	}
	for _, pid := range f.patientIDs {
		for j := range benchObsPerPatient {
			id := uuid.New()
			at := start.Add(time.Duration(rng.IntN(2*365*24)) * time.Hour)
			var o *models.Observation
			if j%5 == 4 {
				o = newObservation(pid.String(), benchLabCodes[rng.IntN(len(benchLabCodes))], at)
			} else {
				o = newObservation(pid.String(), benchVitalCodes[rng.IntN(len(benchVitalCodes))], at)
				o.Category[0].Coding[0].Code = "vital-signs"
			}
			switch r := rng.IntN(100); {
			case r < 2:
				o.Status = "preliminary"
			case r < 3:
				o.Status = "entered-in-error"
			}
			sealed, err := f.observations.phi.seal(observationsTable, id.String(), observationBody(o))
			if err != nil {
				b.Fatal(err)
			}
			obsRows = append(obsRows, []any{id, pid, o.Status, categoryCodes(o), f.observations.codeIndexes(o),
				at, sealed, at, at})
			if len(obsRows) == benchSeedBatch {
				flush()
			}
		}
	}
	flush()

	var auditRows [][]any
	ip := netip.MustParseAddr("192.0.2.10")
	types := []string{"patient", "observation", "user"}
	actions := []string{"create", "read", "list", "update", "delete"}
	for i := range benchAuditEvents {
		n := 1 + rng.IntN(20)
		ids := make([]uuid.UUID, n)
		for k := range ids {
			ids[k] = f.patientIDs[rng.IntN(len(f.patientIDs))]
		}
		at := start.Add(time.Duration(i) * time.Minute)
		auditRows = append(auditRows, []any{at, f.actorIDs[rng.IntN(len(f.actorIDs))], actions[rng.IntN(len(actions))],
			types[rng.IntN(len(types))], ids, "req", ip})
		if len(auditRows) == benchSeedBatch {
			copyRows(b, pool, "audit_log", []string{"occurred_at", "actor_id", "action", "resource_type",
				"resource_ids", "request_id", "client_ip"}, auditRows)
			auditRows = auditRows[:0]
		}
	}
	copyRows(b, pool, "audit_log", []string{"occurred_at", "actor_id", "action", "resource_type",
		"resource_ids", "request_id", "client_ip"}, auditRows)
	// Autovacuum keeps the visibility map current in production; without
	// it count(*) could never use an index-only scan.
	if _, err := pool.Exec(ctx, "VACUUM ANALYZE"); err != nil {
		b.Fatal(err)
	}
	return f
}

func copyRows(b *testing.B, pool *pgxpool.Pool, table string, cols []string, rows [][]any) {
	b.Helper()
	if len(rows) == 0 {
		return
	}
	if _, err := pool.CopyFrom(context.Background(), pgx.Identifier{table}, cols, pgx.CopyFromRows(rows)); err != nil {
		b.Fatalf("seed %s: %v", table, err)
	}
}

func BenchmarkReadPaths(b *testing.B) {
	f := seedBench(b)
	ctx := context.Background()
	pick := func(i int) uuid.UUID { return f.patientIDs[(i*7919)%len(f.patientIDs)] }
	run := func(name string, fn func(i int) error) {
		b.Run(name, func(b *testing.B) {
			b.ReportAllocs()
			i := 0
			for b.Loop() {
				if err := fn(i); err != nil {
					b.Fatal(err)
				}
				i++
			}
		})
	}
	page := func(limit, offset int) Page { return Page{Limit: limit, Offset: offset} }

	// Patients list: first page, and the dashboard's active total.
	run("patients/list", func(int) error {
		_, _, err := f.patients.List(ctx, PatientFilter{}, page(20, 0))
		return err
	})
	run("patients/active-total", func(int) error {
		_, _, err := f.patients.List(ctx, PatientFilter{Active: ptr(true)}, page(1, 0))
		return err
	})
	run("patients/family", func(i int) error {
		_, _, err := f.patients.List(ctx, PatientFilter{Family: fmt.Sprintf("family%04d", i%benchPatients)}, page(20, 0))
		return err
	})

	// Observations: the dashboard's preliminary total, the patient record's
	// list, its vital signs card and a vital sign's history page.
	run("observations/list", func(int) error {
		_, _, err := f.observations.List(ctx, ObservationFilter{}, page(20, 0))
		return err
	})
	run("observations/preliminary-total", func(int) error {
		_, _, err := f.observations.List(ctx, ObservationFilter{Status: "preliminary"}, page(1, 0))
		return err
	})
	run("observations/category", func(int) error {
		_, _, err := f.observations.List(ctx, ObservationFilter{Category: "vital-signs"}, page(20, 0))
		return err
	})
	run("observations/patient", func(i int) error {
		id := pick(i)
		_, _, err := f.observations.List(ctx, ObservationFilter{PatientID: &id}, page(20, 0))
		return err
	})
	run("observations/patient-vitals-50", func(i int) error {
		id := pick(i)
		_, _, err := f.observations.List(ctx, ObservationFilter{PatientID: &id, Category: "vital-signs"},
			page(benchVitalsPageSize, 0))
		return err
	})
	// The opt-in alternative for the vital signs card: one row per code.
	run("observations/patient-latest-vitals", func(i int) error {
		_, err := f.observations.Latest(ctx, LatestFilter{PatientID: pick(i), Category: "vital-signs", Limit: 100})
		return err
	})
	run("observations/patient-code-history", func(i int) error {
		id := pick(i)
		_, _, err := f.observations.List(ctx, ObservationFilter{PatientID: &id, Category: "vital-signs",
			Code: "http://loinc.org|8867-4"}, page(50, 0))
		return err
	})

	// Audit trail: first page, filtered by type and by actor.
	run("audit/list", func(int) error {
		_, _, err := f.audit.List(ctx, AuditFilter{}, page(20, 0))
		return err
	})
	run("audit/resource-type", func(int) error {
		_, _, err := f.audit.List(ctx, AuditFilter{ResourceType: "patient"}, page(20, 0))
		return err
	})
	run("audit/actor", func(i int) error {
		id := f.actorIDs[i%len(f.actorIDs)]
		_, _, err := f.audit.List(ctx, AuditFilter{ActorID: &id}, page(20, 0))
		return err
	})
	run("audit/resource", func(i int) error {
		id := pick(i)
		_, _, err := f.audit.List(ctx, AuditFilter{ResourceID: &id}, page(20, 0))
		return err
	})

	run("users/list", func(int) error {
		_, _, err := f.users.List(ctx, UserFilter{}, page(20, 0))
		return err
	})
	run("users/search", func(int) error {
		_, _, err := f.users.List(ctx, UserFilter{Query: "member01", Role: "nurse",
			Sort: Sort{Key: "lastLoginAt", Desc: true}}, page(20, 0))
		return err
	})
}

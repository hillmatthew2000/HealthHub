package store

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// recordingDB captures the statements a repository sends, so their plans
// can be inspected against the benchmark fixture.
type recordingDB struct {
	DB
	stmts []recorded
}

type recorded struct {
	sql  string
	args []any
}

func (r *recordingDB) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	r.stmts = append(r.stmts, recorded{sql, args})
	return r.DB.Exec(ctx, sql, args...)
}

func (r *recordingDB) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	r.stmts = append(r.stmts, recorded{sql, args})
	return r.DB.Query(ctx, sql, args...)
}

func (r *recordingDB) SendBatch(ctx context.Context, b *pgx.Batch) pgx.BatchResults {
	for _, q := range b.QueuedQueries {
		r.stmts = append(r.stmts, recorded{q.SQL, q.Arguments})
	}
	return r.DB.SendBatch(ctx, b)
}

func (r *recordingDB) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	r.stmts = append(r.stmts, recorded{sql, args})
	return r.DB.QueryRow(ctx, sql, args...)
}

// BenchmarkExplainReadPaths prints EXPLAIN ANALYZE for the statements
// behind the hot read paths. It only runs with HEALTHHUB_EXPLAIN=1 and
// measures nothing itself.
func BenchmarkExplainReadPaths(b *testing.B) {
	if os.Getenv("HEALTHHUB_EXPLAIN") != "1" {
		b.Skip("set HEALTHHUB_EXPLAIN=1 to print query plans")
	}
	f := seedBench(b)
	ctx := context.Background()
	rec := &recordingDB{DB: f.pool}
	keys := f.observations.phi.keys
	patients, observations := NewPatients(rec, keys), NewObservations(rec, keys)
	users, audit := NewUsers(rec), NewAuditLog(rec)
	pid := f.patientIDs[17]
	actor := f.actorIDs[3]

	cases := []struct {
		name string
		fn   func() error
	}{
		{"patients/list", func() error { _, _, err := patients.List(ctx, PatientFilter{}, Page{Limit: 20}); return err }},
		{"patients/active-total", func() error {
			_, _, err := patients.List(ctx, PatientFilter{Active: ptr(true)}, Page{Limit: 1})
			return err
		}},
		{"observations/list", func() error {
			_, _, err := observations.List(ctx, ObservationFilter{}, Page{Limit: 20})
			return err
		}},
		{"observations/category", func() error {
			_, _, err := observations.List(ctx, ObservationFilter{Category: "vital-signs"}, Page{Limit: 20})
			return err
		}},
		{"observations/preliminary-total", func() error {
			_, _, err := observations.List(ctx, ObservationFilter{Status: "preliminary"}, Page{Limit: 1})
			return err
		}},
		{"observations/patient-vitals-50", func() error {
			_, _, err := observations.List(ctx, ObservationFilter{PatientID: &pid, Category: "vital-signs"}, Page{Limit: 50})
			return err
		}},
		{"observations/patient-latest-vitals", func() error {
			_, err := observations.Latest(ctx, LatestFilter{PatientID: pid, Category: "vital-signs", Limit: 100})
			return err
		}},
		{"observations/patient-code-history", func() error {
			_, _, err := observations.List(ctx, ObservationFilter{PatientID: &pid, Category: "vital-signs",
				Code: "http://loinc.org|8867-4"}, Page{Limit: 50})
			return err
		}},
		{"audit/list", func() error { _, _, err := audit.List(ctx, AuditFilter{}, Page{Limit: 20}); return err }},
		{"audit/resource-type", func() error {
			_, _, err := audit.List(ctx, AuditFilter{ResourceType: "patient"}, Page{Limit: 20})
			return err
		}},
		{"audit/actor", func() error {
			_, _, err := audit.List(ctx, AuditFilter{ActorID: &actor}, Page{Limit: 20})
			return err
		}},
		{"audit/resource", func() error {
			_, _, err := audit.List(ctx, AuditFilter{ResourceID: &pid}, Page{Limit: 20})
			return err
		}},
		{"users/list", func() error { _, _, err := users.List(ctx, UserFilter{}, Page{Limit: 20}); return err }},
		{"users/search", func() error {
			_, _, err := users.List(ctx, UserFilter{Query: "member01", Role: "nurse", Sort: Sort{Key: "lastLoginAt", Desc: true}}, Page{Limit: 20})
			return err
		}},
	}
	for _, c := range cases {
		rec.stmts = nil
		if err := c.fn(); err != nil {
			b.Fatalf("%s: %v", c.name, err)
		}
		for _, s := range rec.stmts {
			explain(b, f, c.name, s)
		}
	}
}

func explain(b *testing.B, f *benchFixture, name string, s recorded) {
	b.Helper()
	rows, err := f.pool.Query(context.Background(), "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) "+s.sql, s.args...)
	if err != nil {
		b.Fatalf("%s: explain: %v", name, err)
	}
	lines, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		b.Fatal(err)
	}
	// pgx caches prepared statements, and after five executions PostgreSQL
	// may switch to a generic plan that ignores the parameter values.
	conn, err := f.pool.Acquire(context.Background())
	if err != nil {
		b.Fatal(err)
	}
	defer conn.Release()
	// The raw protocol leaves the $n placeholders for the server to plan.
	results, err := conn.Conn().PgConn().Exec(context.Background(), "EXPLAIN (GENERIC_PLAN, COSTS OFF) "+s.sql).ReadAll()
	if err != nil {
		b.Fatalf("%s: explain generic: %v", name, err)
	}
	var generic []string
	for _, r := range results {
		for _, row := range r.Rows {
			generic = append(generic, string(row[0]))
		}
	}
	fmt.Printf("=== %s\n%s\n%s\n--- generic plan\n%s\n\n", name, strings.Join(strings.Fields(s.sql), " "),
		strings.Join(lines, "\n"), strings.Join(generic, "\n"))
}

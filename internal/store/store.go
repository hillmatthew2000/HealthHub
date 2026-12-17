// Package store is the PostgreSQL data layer. It owns the schema (embedded,
// versioned migrations) and exposes one repository per aggregate. Protected
// health information is encrypted before it is written; see phi.go.
package store

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Errors returned by the repositories. Handlers map them to HTTP statuses.
var (
	// ErrNotFound means no row matched.
	ErrNotFound = errors.New("store: not found")
	// ErrConflict means a uniqueness constraint was violated.
	ErrConflict = errors.New("store: conflict")
	// ErrInvalidReference means a foreign key pointed at a missing row.
	ErrInvalidReference = errors.New("store: invalid reference")
	// ErrLastAdmin means a change would leave no active administrator.
	ErrLastAdmin = errors.New("store: at least one active administrator is required")
)

// PoolConfig configures the connection pool.
type PoolConfig struct {
	URL             string
	MaxConns        int32
	MinConns        int32
	MaxConnLifetime time.Duration
	MaxConnIdleTime time.Duration
}

// Open connects to PostgreSQL and verifies the connection.
func Open(ctx context.Context, cfg PoolConfig) (*pgxpool.Pool, error) {
	pc, err := pgxpool.ParseConfig(cfg.URL)
	if err != nil {
		// The parse error can echo the URL, password included.
		return nil, errors.New("store: DATABASE_URL is not a valid PostgreSQL connection string")
	}
	if cfg.MaxConns > 0 {
		pc.MaxConns = cfg.MaxConns
	}
	if cfg.MinConns > 0 {
		pc.MinConns = cfg.MinConns
	}
	if cfg.MaxConnLifetime > 0 {
		pc.MaxConnLifetime = cfg.MaxConnLifetime
	}
	if cfg.MaxConnIdleTime > 0 {
		pc.MaxConnIdleTime = cfg.MaxConnIdleTime
	}
	configureSessions(pc)

	pool, err := pgxpool.NewWithConfig(ctx, pc)
	if err != nil {
		return nil, fmt.Errorf("store: create pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("store: connect: %w", err)
	}
	return pool, nil
}

// configureSessions sets up every connection the pool opens. Settings
// given in DATABASE_URL take precedence, except the time zone.
func configureSessions(pc *pgxpool.Config) {
	params := pc.ConnConfig.RuntimeParams
	params["timezone"] = "UTC"
	if params["application_name"] == "" {
		params["application_name"] = "healthhub"
	}
	// pgx prepares and caches every statement. After five executions
	// PostgreSQL may switch a cached statement to a generic plan, which
	// ignores the parameter values. For a page of observations in a common
	// category that plan reads and sorts every matching row through the
	// category index, where the plan for the actual value walks the time
	// index and stops after one page. Planning each execution with its
	// values costs tens of microseconds per statement and keeps the plans
	// that fit the values.
	if params["plan_cache_mode"] == "" {
		params["plan_cache_mode"] = "force_custom_plan"
	}
	pc.AfterConnect = func(_ context.Context, conn *pgx.Conn) error {
		scanTimesInUTC(conn)
		registerUUID(conn.TypeMap())
		return nil
	}
}

// scanTimesInUTC makes timestamptz values scan as UTC times. pgx otherwise
// returns them in the server process's local time zone, so API responses
// would carry whatever offset the host happens to use.
func scanTimesInUTC(conn *pgx.Conn) {
	conn.TypeMap().RegisterType(&pgtype.Type{
		Name:  "timestamptz",
		OID:   pgtype.TimestamptzOID,
		Codec: &pgtype.TimestamptzCodec{ScanLocation: time.UTC},
	})
}

// DB is the subset of pgxpool.Pool and pgx.Tx used by the repositories.
type DB interface {
	Begin(ctx context.Context) (pgx.Tx, error)
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	SendBatch(ctx context.Context, b *pgx.Batch) pgx.BatchResults
}

// Page selects a window of an ordered result.
type Page struct {
	Limit  int
	Offset int
}

// mapError translates driver errors into the package's sentinel errors.
func mapError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505": // unique_violation
			return fmt.Errorf("%w: %s", ErrConflict, pgErr.ConstraintName)
		case "23503": // foreign_key_violation
			return fmt.Errorf("%w: %s", ErrInvalidReference, pgErr.ConstraintName)
		}
	}
	return err
}

// where accumulates the conditions of a filtered query. Values are always
// passed as parameters: a condition holds only the placeholder for its
// value, as "%d" for the parameter number.
type where struct {
	conds []string
	args  []any
}

func (w *where) add(cond string, arg any) {
	w.args = append(w.args, arg)
	w.conds = append(w.conds, fmt.Sprintf(cond, len(w.args)))
}

// sql returns the WHERE clause, or "" when there are no conditions.
func (w *where) sql() string {
	if len(w.conds) == 0 {
		return ""
	}
	return " WHERE " + strings.Join(w.conds, " AND ")
}

// countAndList sends the count of a filtered query and the query for one
// page together, so a list costs one round trip to the database rather
// than two. It returns the page's rows, converted by scan, and the count.
func countAndList[T any](ctx context.Context, db DB, countSQL string, countArgs []any,
	pageSQL string, pageArgs []any, scan func(pgx.Rows) (T, error)) ([]T, int, error) {
	batch := &pgx.Batch{}
	batch.Queue(countSQL, countArgs...)
	batch.Queue(pageSQL, pageArgs...)
	results := db.SendBatch(ctx, batch)
	// Closing twice is safe; the explicit Close below reports errors.
	defer func() { _ = results.Close() }()

	var total int
	if err := results.QueryRow().Scan(&total); err != nil {
		return nil, 0, mapError(err)
	}
	rows, err := results.Query()
	if err != nil {
		return nil, 0, mapError(err)
	}
	defer rows.Close()
	out := []T{}
	for rows.Next() {
		v, err := scan(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, v)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, mapError(err)
	}
	rows.Close()
	if err := results.Close(); err != nil {
		return nil, 0, mapError(err)
	}
	return out, total, nil
}

// Sort orders a list by one of a repository's sort keys, such as
// "createdAt". The zero value keeps the repository's default order.
type Sort struct {
	Key  string
	Desc bool
}

// ErrUnknownSortKey is returned for a sort key a list does not offer.
var ErrUnknownSortKey = errors.New("store: unknown sort key")

// sortColumn is the SQL a sort key orders by.
type sortColumn struct {
	expr string
	// nullable columns sort their NULLs last in either direction.
	nullable bool
}

// orderBy returns the ORDER BY clause for s. Only the expressions in keys
// reach the SQL; the key itself never does. id breaks ties so that pages
// do not overlap.
func orderBy(s Sort, keys map[string]sortColumn, fallback string) (string, error) {
	if s.Key == "" {
		return " ORDER BY " + fallback, nil
	}
	col, ok := keys[s.Key]
	if !ok {
		return "", fmt.Errorf("%w %q", ErrUnknownSortKey, s.Key)
	}
	dir := " ASC"
	if s.Desc {
		dir = " DESC"
	}
	nulls := ""
	if col.nullable {
		nulls = " NULLS LAST"
	}
	return " ORDER BY " + col.expr + dir + nulls + ", id", nil
}

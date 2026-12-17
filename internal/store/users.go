package store

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/hillmatthew2000/HealthHub/internal/models"
)

// Users stores staff accounts.
type Users struct {
	db  DB
	now func() time.Time
}

// NewUsers returns a user repository.
func NewUsers(db DB) *Users {
	return &Users{db: db, now: time.Now}
}

const userColumns = `id, email, password_hash, first_name, last_name, roles, active,
	last_login_at, created_at, updated_at, created_by, token_version`

func scanUser(row pgx.Row) (*models.User, error) {
	var (
		u         models.User
		id        uuid.UUID
		createdBy *uuid.UUID
	)
	err := row.Scan(&id, &u.Email, &u.PasswordHash, &u.FirstName, &u.LastName, &u.Roles, &u.Active,
		&u.LastLoginAt, &u.CreatedAt, &u.UpdatedAt, &createdBy, &u.TokenVersion)
	if err != nil {
		return nil, mapError(err)
	}
	u.ID = id.String()
	if createdBy != nil {
		u.CreatedBy = createdBy.String()
	}
	return &u, nil
}

// Create inserts u, assigning its ID and timestamps. It returns ErrConflict
// if the email address is taken.
func (r *Users) Create(ctx context.Context, u *models.User) error {
	id := uuid.New()
	now := r.now().UTC()
	createdBy, err := optionalUUID(u.CreatedBy)
	if err != nil {
		return err
	}
	roles := u.Roles
	if roles == nil {
		roles = []string{}
	}
	var tokenVersion int
	err = r.db.QueryRow(ctx, `
		INSERT INTO users (id, email, password_hash, first_name, last_name, roles, active,
		                   created_at, updated_at, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9)
		RETURNING token_version`,
		id, u.Email, u.PasswordHash, u.FirstName, u.LastName, roles, u.Active, now, createdBy).Scan(&tokenVersion)
	if err != nil {
		return mapError(err)
	}
	u.TokenVersion = tokenVersion
	u.ID, u.Roles, u.CreatedAt, u.UpdatedAt = id.String(), roles, now, now
	return nil
}

// Get returns the user with the given ID.
func (r *Users) Get(ctx context.Context, id uuid.UUID) (*models.User, error) {
	return scanUser(r.db.QueryRow(ctx, `SELECT `+userColumns+` FROM users WHERE id = $1`, id))
}

// TokenState returns what decides whether the account's access tokens are
// still accepted: whether it is active, and its token version. It reads
// two columns where Get reads the whole account, and runs on every
// authenticated request.
func (r *Users) TokenState(ctx context.Context, id uuid.UUID) (active bool, tokenVersion int, err error) {
	err = r.db.QueryRow(ctx, `SELECT active, token_version FROM users WHERE id = $1`, id).Scan(&active, &tokenVersion)
	if err != nil {
		return false, 0, mapError(err)
	}
	return active, tokenVersion, nil
}

// GetByEmail returns the user with the given (normalised) email address.
func (r *Users) GetByEmail(ctx context.Context, email string) (*models.User, error) {
	return scanUser(r.db.QueryRow(ctx, `SELECT `+userColumns+` FROM users WHERE email = $1`, email))
}

// UserFilter narrows a user listing. The zero value lists every account in
// email order.
type UserFilter struct {
	// Query matches part of the email address, first name or last name,
	// ignoring case.
	Query  string
	Role   string
	Active *bool
	// Sort takes the keys in UserSortKeys.
	Sort Sort
}

// UserSortKeys are the keys users can be sorted by.
var UserSortKeys = []string{"email", "firstName", "lastName", "createdAt", "lastLoginAt"}

var userSort = map[string]sortColumn{
	"email":       {expr: "email"},
	"firstName":   {expr: "first_name"},
	"lastName":    {expr: "last_name"},
	"createdAt":   {expr: "created_at"},
	"lastLoginAt": {expr: "last_login_at", nullable: true},
}

// likeEscaper escapes the LIKE wildcards in a search term, so "_" and "%"
// match themselves.
var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// List returns the users matching f, by default ordered by email, and the
// number of matches.
func (r *Users) List(ctx context.Context, f UserFilter, page Page) ([]models.User, int, error) {
	var w where
	if q := strings.TrimSpace(f.Query); q != "" {
		w.add("(email ILIKE $%[1]d OR first_name ILIKE $%[1]d OR last_name ILIKE $%[1]d)",
			"%"+likeEscaper.Replace(q)+"%")
	}
	if f.Role != "" {
		w.add("$%d = ANY (roles)", f.Role)
	}
	if f.Active != nil {
		w.add("active = $%d", *f.Active)
	}
	order, err := orderBy(f.Sort, userSort, "email")
	if err != nil {
		return nil, 0, err
	}
	cond, args := w.sql(), w.args
	pageArgs := append(args[:len(args):len(args)], page.Limit, page.Offset)
	return countAndList(ctx, r.db, `SELECT count(*) FROM users`+cond, args,
		fmt.Sprintf(`SELECT %s FROM users%s%s LIMIT $%d OFFSET $%d`,
			userColumns, cond, order, len(pageArgs)-1, len(pageArgs)), pageArgs,
		func(row pgx.Rows) (models.User, error) {
			u, err := scanUser(row)
			if err != nil {
				return models.User{}, err
			}
			return *u, nil
		})
}

// UserUpdate lists the fields that may be changed after an account is
// created. Nil fields are left as they are. Email must already be
// normalised; changing it increments the token version, which invalidates
// the account's existing tokens.
type UserUpdate struct {
	Roles  *[]string
	Active *bool
	Email  *string
}

// Update applies upd to the user and returns the updated row. It returns
// ErrConflict if the new email address is taken, and ErrLastAdmin, changing
// nothing, if the update would demote or deactivate the only remaining
// active administrator.
func (r *Users) Update(ctx context.Context, id uuid.UUID, upd UserUpdate) (*models.User, error) {
	var roles []string
	if upd.Roles != nil {
		roles = *upd.Roles
		if roles == nil {
			roles = []string{}
		}
	}
	var user *models.User
	err := pgx.BeginFunc(ctx, r.db, func(tx pgx.Tx) error {
		// Lock the active administrators first, so concurrent updates that
		// each remove a different one are serialised and cannot together
		// remove them all.
		var before int
		err := tx.QueryRow(ctx, `
			SELECT count(*) FROM (
				SELECT 1 FROM users WHERE active AND 'admin' = ANY (roles) FOR UPDATE
			) AS admins`).Scan(&before)
		if err != nil {
			return mapError(err)
		}
		// Every SET expression sees the row as it was before the update, so
		// the version only moves when the address actually changes.
		u, err := scanUser(tx.QueryRow(ctx, `
			UPDATE users SET
				roles         = CASE WHEN $2::boolean THEN $3::text[] ELSE roles END,
				active        = COALESCE($4, active),
				email         = COALESCE($6::text, email),
				token_version = CASE WHEN $6::text IS NOT NULL AND $6::text <> email
				                     THEN token_version + 1 ELSE token_version END,
				updated_at    = $5
			WHERE id = $1
			RETURNING `+userColumns,
			id, upd.Roles != nil, roles, upd.Active, r.now().UTC(), upd.Email))
		if err != nil {
			return err
		}
		if before > 0 {
			after, err := countAdmins(ctx, tx)
			if err != nil {
				return err
			}
			if after == 0 {
				return ErrLastAdmin
			}
		}
		user = u
		return nil
	})
	if err != nil {
		return nil, err
	}
	return user, nil
}

// SetPassword replaces the user's password hash and increments the token
// version in the same statement, so tokens issued before the change stop
// working. It returns the updated row.
func (r *Users) SetPassword(ctx context.Context, id uuid.UUID, hash string) (*models.User, error) {
	return scanUser(r.db.QueryRow(ctx, `
		UPDATE users SET password_hash = $2, token_version = token_version + 1, updated_at = $3
		WHERE id = $1
		RETURNING `+userColumns,
		id, hash, r.now().UTC()))
}

// RecordLogin stores the time of a successful login.
func (r *Users) RecordLogin(ctx context.Context, id uuid.UUID) error {
	_, err := r.db.Exec(ctx, `UPDATE users SET last_login_at = $2 WHERE id = $1`, id, r.now().UTC())
	return mapError(err)
}

// CountAdmins returns the number of active administrators.
func (r *Users) CountAdmins(ctx context.Context) (int, error) {
	return countAdmins(ctx, r.db)
}

func countAdmins(ctx context.Context, db DB) (int, error) {
	var n int
	err := db.QueryRow(ctx, `SELECT count(*) FROM users WHERE active AND 'admin' = ANY (roles)`).Scan(&n)
	return n, mapError(err)
}

// optionalUUID parses s, treating "" as NULL.
func optionalUUID(s string) (*uuid.UUID, error) {
	if s == "" {
		return nil, nil
	}
	id, err := uuid.Parse(s)
	if err != nil {
		return nil, fmt.Errorf("store: invalid user ID %q", s)
	}
	return &id, nil
}

package store

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/hillmatthew2000/HealthHub/internal/models"
	"github.com/hillmatthew2000/HealthHub/pkg/encryption"
)

const observationsTable = "observations"

// Observations stores observation resources, encrypted at rest.
type Observations struct {
	db  DB
	phi phi
	now func() time.Time
}

// NewObservations returns an observation repository.
func NewObservations(db DB, keys *encryption.Keys) *Observations {
	return &Observations{db: db, phi: phi{keys: keys}, now: time.Now}
}

// ObservationFilter narrows an observation listing.
type ObservationFilter struct {
	PatientID *uuid.UUID
	Status    string
	// Category matches a category code such as "laboratory".
	Category string
	// Code matches a coding exactly, either as "system|code" or as a bare
	// code.
	Code string
	From *time.Time
	To   *time.Time
	// Sort takes the keys in ObservationSortKeys. The default is most
	// recent first.
	Sort Sort
}

// ObservationSortKeys are the keys observations can be sorted by.
var ObservationSortKeys = []string{"effectiveAt"}

var observationSort = map[string]sortColumn{"effectiveAt": {expr: "effective_at"}}

const observationColumns = `id, patient_id, status, effective_at, resource, created_at, updated_at, created_by`

// categoryCodes returns the normalised category codes of o.
func categoryCodes(o *models.Observation) []string {
	out := []string{}
	for _, c := range o.Category {
		for _, coding := range c.Coding {
			if code := strings.ToLower(strings.TrimSpace(coding.Code)); code != "" {
				out = append(out, code)
			}
		}
	}
	return out
}

// codeIndexes returns blind indexes of every coding of the observation
// code, both qualified by system and bare.
func (r *Observations) codeIndexes(o *models.Observation) []string {
	var values []string
	for _, c := range o.Code.Coding {
		if c.Code == "" {
			continue
		}
		values = append(values, c.Code)
		if c.System != "" {
			values = append(values, c.System+"|"+c.Code)
		}
	}
	return r.phi.indexes(indexObsCode, NormaliseCode, values...)
}

func observationBody(o *models.Observation) models.Observation {
	b := *o
	b.ID, b.CreatedBy = "", ""
	b.CreatedAt, b.UpdatedAt = time.Time{}, time.Time{}
	return b
}

func patientRef(o *models.Observation) (uuid.UUID, error) {
	s, ok := o.Subject.PatientID()
	if !ok {
		return uuid.Nil, fmt.Errorf("%w: subject must reference a patient", ErrInvalidReference)
	}
	id, err := uuid.Parse(s)
	if err != nil {
		return uuid.Nil, fmt.Errorf("%w: subject must reference a patient", ErrInvalidReference)
	}
	return id, nil
}

// Create inserts o, assigning its ID and timestamps. It returns
// ErrInvalidReference if the subject patient does not exist.
func (r *Observations) Create(ctx context.Context, o *models.Observation) error {
	patientID, err := patientRef(o)
	if err != nil {
		return err
	}
	createdBy, err := optionalUUID(o.CreatedBy)
	if err != nil {
		return err
	}
	id := uuid.New()
	sealed, err := r.phi.seal(observationsTable, id.String(), observationBody(o))
	if err != nil {
		return err
	}
	now := r.now().UTC()
	_, err = r.db.Exec(ctx, `
		INSERT INTO observations (id, patient_id, status, category, code_bidx, effective_at, resource,
		                          created_at, updated_at, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9)`,
		id, patientID, o.Status, categoryCodes(o), r.codeIndexes(o), o.EffectiveDateTime.UTC(), sealed, now, createdBy)
	if err != nil {
		return mapError(err)
	}
	o.ID, o.CreatedAt, o.UpdatedAt = id.String(), now, now
	return nil
}

func (r *Observations) scan(row pgx.Row) (*models.Observation, error) {
	var (
		id          uuid.UUID
		patientID   uuid.UUID
		status      string
		effectiveAt time.Time
		sealed      []byte
		createdAt   time.Time
		updatedAt   time.Time
		createdBy   *uuid.UUID
	)
	if err := row.Scan(&id, &patientID, &status, &effectiveAt, &sealed, &createdAt, &updatedAt, &createdBy); err != nil {
		return nil, mapError(err)
	}
	var o models.Observation
	sid := id.String()
	if err := r.phi.open(observationsTable, sid, sealed, &o); err != nil {
		return nil, err
	}
	o.ID, o.Status = sid, status
	o.Subject.Reference = models.PatientReferencePrefix + patientID.String()
	o.CreatedAt, o.UpdatedAt = createdAt, updatedAt
	if createdBy != nil {
		o.CreatedBy = createdBy.String()
	}
	return &o, nil
}

// Get returns the observation with the given ID.
func (r *Observations) Get(ctx context.Context, id uuid.UUID) (*models.Observation, error) {
	return r.scan(r.db.QueryRow(ctx, `SELECT `+observationColumns+` FROM observations WHERE id = $1`, id))
}

// filter returns the WHERE clause and parameters selecting f.
func (r *Observations) filter(f ObservationFilter) (string, []any) {
	var w where
	if f.PatientID != nil {
		w.add("patient_id = $%d", *f.PatientID)
	}
	if f.Status != "" {
		w.add("status = $%d", f.Status)
	}
	// Across all patients the category and code filters use their GIN
	// indexes. Within one patient they are written as "= ANY", which means
	// the same but cannot use those indexes, so the patient's rows come from
	// the patient index alone. Otherwise the planner intersects the patient
	// index with the posting list of a common code or category, which grows
	// with the whole table rather than with the patient's history.
	contains := "%s @> ARRAY[$%%d::text]"
	if f.PatientID != nil {
		contains = "$%%d = ANY (%s)"
	}
	if f.Category != "" {
		w.add(fmt.Sprintf(contains, "category"), strings.ToLower(strings.TrimSpace(f.Category)))
	}
	if f.Code != "" {
		w.add(fmt.Sprintf(contains, "code_bidx"), r.phi.index(indexObsCode, NormaliseCode(f.Code)))
	}
	if f.From != nil {
		w.add("effective_at >= $%d", f.From.UTC())
	}
	if f.To != nil {
		w.add("effective_at <= $%d", f.To.UTC())
	}
	return w.sql(), w.args
}

// List returns the observations matching f, by default most recent first,
// and the total number of matches.
func (r *Observations) List(ctx context.Context, f ObservationFilter, page Page) ([]models.Observation, int, error) {
	order, err := orderBy(f.Sort, observationSort, "effective_at DESC, id")
	if err != nil {
		return nil, 0, err
	}
	cond, args := r.filter(f)
	pageArgs := append(args[:len(args):len(args)], page.Limit, page.Offset)
	return countAndList(ctx, r.db, `SELECT count(*) FROM observations`+cond, args,
		fmt.Sprintf(`SELECT %s FROM observations%s%s LIMIT $%d OFFSET $%d`,
			observationColumns, cond, order, len(pageArgs)-1, len(pageArgs)), pageArgs, r.scanValue)
}

// scanValue scans one observation row by value.
func (r *Observations) scanValue(row pgx.Rows) (models.Observation, error) {
	o, err := r.scan(row)
	if err != nil {
		return models.Observation{}, err
	}
	return *o, nil
}

// LatestFilter selects a patient's latest observations.
type LatestFilter struct {
	PatientID uuid.UUID
	// Category matches a category code such as "vital-signs".
	Category string
	// Codes limits the result to these codes, each "system|code" or a bare
	// code. Empty means every code.
	Codes []string
	// Status matches one status. Empty means every status except
	// entered-in-error and cancelled, which were never valid results.
	Status string
	// Limit caps the number of observations returned.
	Limit int
}

// invalidStatuses are left out of the latest readings unless asked for.
var invalidStatuses = []string{"entered-in-error", "cancelled"}

// Latest returns, for each code among the patient's matching observations,
// the most recent observation with that code, newest first. Ties on the
// effective time go to the same observation the list shows first. An
// observation coded both by system and bare counts for both, but appears
// once; observations with only a text code have no code and are left out.
//
// Codes are only stored as blind indexes, so the grouping happens on the
// index values. The patient's rows come from the patient index.
func (r *Observations) Latest(ctx context.Context, f LatestFilter) ([]models.Observation, error) {
	var w where
	w.add("patient_id = $%d", f.PatientID)
	// "= ANY" keeps the plan on the patient index; see filter.
	if f.Category != "" {
		w.add("$%d = ANY (category)", strings.ToLower(strings.TrimSpace(f.Category)))
	}
	if f.Status != "" {
		w.add("status = $%d", f.Status)
	} else {
		w.add("status <> ALL ($%d::text[])", invalidStatuses)
	}
	if len(f.Codes) > 0 {
		w.add("c.idx = ANY ($%d::text[])", r.phi.indexes(indexObsCode, NormaliseCode, f.Codes...))
	}
	args := append(w.args, f.Limit)
	rows, err := r.db.Query(ctx, fmt.Sprintf(`
		SELECT %s FROM observations
		WHERE id IN (
			SELECT DISTINCT ON (c.idx) o.id
			FROM observations o CROSS JOIN LATERAL unnest(o.code_bidx) AS c(idx)%s
			ORDER BY c.idx, o.effective_at DESC, o.id
		)
		ORDER BY effective_at DESC, id
		LIMIT $%d`, observationColumns, w.sql(), len(args)), args...)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []models.Observation{}
	for rows.Next() {
		o, err := r.scanValue(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	return out, mapError(rows.Err())
}

// Update replaces the observation's resource; o is updated with the stored
// metadata. It returns ErrInvalidReference if the subject patient does not
// exist.
func (r *Observations) Update(ctx context.Context, o *models.Observation) error {
	id, err := uuid.Parse(o.ID)
	if err != nil {
		return ErrNotFound
	}
	patientID, err := patientRef(o)
	if err != nil {
		return err
	}
	sealed, err := r.phi.seal(observationsTable, id.String(), observationBody(o))
	if err != nil {
		return err
	}
	var (
		createdAt time.Time
		createdBy *uuid.UUID
	)
	now := r.now().UTC()
	err = r.db.QueryRow(ctx, `
		UPDATE observations SET patient_id = $2, status = $3, category = $4, code_bidx = $5,
		       effective_at = $6, resource = $7, updated_at = $8
		WHERE id = $1
		RETURNING created_at, created_by`,
		id, patientID, o.Status, categoryCodes(o), r.codeIndexes(o), o.EffectiveDateTime.UTC(), sealed, now).
		Scan(&createdAt, &createdBy)
	if err != nil {
		return mapError(err)
	}
	o.CreatedAt, o.UpdatedAt, o.CreatedBy = createdAt, now, ""
	if createdBy != nil {
		o.CreatedBy = createdBy.String()
	}
	return nil
}

// Delete removes the observation.
func (r *Observations) Delete(ctx context.Context, id uuid.UUID) error {
	tag, err := r.db.Exec(ctx, `DELETE FROM observations WHERE id = $1`, id)
	if err != nil {
		return mapError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

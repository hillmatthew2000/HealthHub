package store

import (
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
)

// valuesRow is a pgx.Row that scans fixed values. Like pgx it copies byte
// slices, so a scan may keep or overwrite what it gets.
type valuesRow []any

func (r valuesRow) Scan(dest ...any) error {
	if len(dest) != len(r) {
		return fmt.Errorf("scan %d values into %d targets", len(r), len(dest))
	}
	for i, d := range dest {
		switch d := d.(type) {
		case *uuid.UUID:
			*d = r[i].(uuid.UUID)
		case **uuid.UUID:
			v := r[i].(uuid.UUID)
			*d = &v
		case *bool:
			*d = r[i].(bool)
		case *string:
			*d = r[i].(string)
		case *[]byte:
			*d = append([]byte(nil), r[i].([]byte)...)
		case *time.Time:
			*d = r[i].(time.Time)
		default:
			return fmt.Errorf("unexpected scan target %T", d)
		}
	}
	return nil
}

// BenchmarkScanRow measures the Go side of reading one row: scanning,
// decrypting and decoding the resource. No database is needed.
func BenchmarkScanRow(b *testing.B) {
	keys := testKeys(b)
	patients, observations := NewPatients(nil, keys), NewObservations(nil, keys)
	now := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	creator := uuid.New()

	pid := uuid.New()
	p := newPatient("Rivera", "Ana")
	sealedPatient, err := patients.phi.seal(patientsTable, pid.String(), patientBody(p))
	if err != nil {
		b.Fatal(err)
	}
	patientRow := valuesRow{pid, true, "female", sealedPatient, now, now, creator}

	oid := uuid.New()
	o := newObservation(pid.String(), "2339-0", now)
	sealedObservation, err := observations.phi.seal(observationsTable, oid.String(), observationBody(o))
	if err != nil {
		b.Fatal(err)
	}
	observationRow := valuesRow{oid, pid, "final", now, sealedObservation, now, now, creator}

	b.Run("patient", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if _, err := patients.scan(patientRow); err != nil {
				b.Fatal(err)
			}
		}
	})
	b.Run("observation", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if _, err := observations.scan(observationRow); err != nil {
				b.Fatal(err)
			}
		}
	})
}

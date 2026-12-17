package store

import (
	"bytes"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

func uuidMaps() (plain, fast *pgtype.Map) {
	plain, fast = pgtype.NewMap(), pgtype.NewMap()
	registerUUID(fast)
	return plain, fast
}

// The registered codec must send exactly what pgx sent before, in both
// formats, for single IDs, pointers, NULLs and arrays.
func TestUUIDCodecEncodesAsBefore(t *testing.T) {
	plain, fast := uuidMaps()
	a, b := uuid.New(), uuid.New()
	var nilID *uuid.UUID
	cases := []struct {
		name  string
		oid   uint32
		value any
	}{
		{"uuid", pgtype.UUIDOID, a},
		{"pointer", pgtype.UUIDOID, &a},
		{"nil pointer", pgtype.UUIDOID, nilID},
		{"array", pgtype.UUIDArrayOID, []uuid.UUID{a, b}},
		{"empty array", pgtype.UUIDArrayOID, []uuid.UUID{}},
		{"pgtype", pgtype.UUIDOID, pgtype.UUID{Bytes: a, Valid: true}},
		{"string", pgtype.UUIDOID, a.String()},
	}
	for _, c := range cases {
		for _, format := range []int16{pgtype.BinaryFormatCode, pgtype.TextFormatCode} {
			want, wantErr := plain.Encode(c.oid, format, c.value, nil)
			got, err := fast.Encode(c.oid, format, c.value, nil)
			if (err != nil) != (wantErr != nil) {
				t.Fatalf("%s/%d: encode error %v, pgx gives %v", c.name, format, err, wantErr)
			}
			if !bytes.Equal(got, want) || (got == nil) != (want == nil) {
				t.Errorf("%s/%d: encoded %x, want %x", c.name, format, got, want)
			}
		}
	}
}

func TestUUIDCodecScansAsBefore(t *testing.T) {
	plain, fast := uuidMaps()
	a, b := uuid.New(), uuid.New()
	for _, format := range []int16{pgtype.BinaryFormatCode, pgtype.TextFormatCode} {
		one, err := plain.Encode(pgtype.UUIDOID, format, a, nil)
		if err != nil {
			t.Fatal(err)
		}
		many, err := plain.Encode(pgtype.UUIDArrayOID, format, []uuid.UUID{a, b}, nil)
		if err != nil {
			t.Fatal(err)
		}
		for _, m := range []*pgtype.Map{plain, fast} {
			var got uuid.UUID
			if err := m.Scan(pgtype.UUIDOID, format, one, &got); err != nil || got != a {
				t.Errorf("format %d: scanned %v, %v; want %v", format, got, err, a)
			}
			var ptr *uuid.UUID
			if err := m.Scan(pgtype.UUIDOID, format, one, &ptr); err != nil || ptr == nil || *ptr != a {
				t.Errorf("format %d: scanned pointer %v, %v; want %v", format, ptr, err, a)
			}
			ptr = &b
			if err := m.Scan(pgtype.UUIDOID, format, nil, &ptr); err != nil || ptr != nil {
				t.Errorf("format %d: scanned NULL into pointer as %v, %v", format, ptr, err)
			}
			// uuid.UUID's Scan leaves the target alone for NULL.
			kept := b
			if err := m.Scan(pgtype.UUIDOID, format, nil, &kept); err != nil || kept != b {
				t.Errorf("format %d: scanned NULL as %v, %v; want %v unchanged", format, kept, err, b)
			}
			var ids []uuid.UUID
			if err := m.Scan(pgtype.UUIDArrayOID, format, many, &ids); err != nil || !slices.Equal(ids, []uuid.UUID{a, b}) {
				t.Errorf("format %d: scanned array %v, %v", format, ids, err)
			}
		}
	}
	var got uuid.UUID
	if err := fast.Scan(pgtype.UUIDOID, pgtype.BinaryFormatCode, []byte{1, 2, 3}, &got); err == nil {
		t.Error("scanned a 3 byte uuid without an error")
	}
}

func BenchmarkUUIDCodec(b *testing.B) {
	plain, fast := uuidMaps()
	ids := make([]uuid.UUID, 20)
	for i := range ids {
		ids[i] = uuid.New()
	}
	one, err := plain.Encode(pgtype.UUIDOID, pgtype.BinaryFormatCode, ids[0], nil)
	if err != nil {
		b.Fatal(err)
	}
	for _, m := range []struct {
		name string
		m    *pgtype.Map
	}{{"pgx", plain}, {"registered", fast}} {
		b.Run(m.name+"/encode", func(b *testing.B) {
			b.ReportAllocs()
			buf := make([]byte, 0, 64)
			for b.Loop() {
				if _, err := m.m.Encode(pgtype.UUIDOID, pgtype.BinaryFormatCode, ids[0], buf[:0]); err != nil {
					b.Fatal(err)
				}
			}
		})
		b.Run(m.name+"/encode-array-20", func(b *testing.B) {
			b.ReportAllocs()
			buf := make([]byte, 0, 1024)
			for b.Loop() {
				if _, err := m.m.Encode(pgtype.UUIDArrayOID, pgtype.BinaryFormatCode, ids, buf[:0]); err != nil {
					b.Fatal(err)
				}
			}
		})
		b.Run(m.name+"/scan", func(b *testing.B) {
			b.ReportAllocs()
			var id uuid.UUID
			for b.Loop() {
				if err := m.m.Scan(pgtype.UUIDOID, pgtype.BinaryFormatCode, one, &id); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

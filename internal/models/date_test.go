package models

import (
	"encoding/json"
	"testing"
	"time"
)

// referenceDate decodes and encodes dates the way Date did before its fast
// paths: through encoding/json, trying RFC 3339 first.
type referenceDate struct{ time.Time }

func (d referenceDate) MarshalJSON() ([]byte, error) {
	return json.Marshal(d.Format(DateLayout))
}

func (d *referenceDate) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err != nil {
		return err
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		*d = referenceDate{NewDate(t.Date()).Time}
		return nil
	}
	parsed, err := ParseDate(s)
	if err != nil {
		return err
	}
	*d = referenceDate(parsed)
	return nil
}

func TestDateJSONMatchesReference(t *testing.T) {
	inputs := []string{
		`"2026-01-31"`, `"1984-03-02"`, `"0001-01-01"`, `"9999-12-31"`, `"2024-02-29"`,
		`"2023-02-29"`, `"2026-13-01"`, `"2026-1-31"`, `"20260131"`, `"2026-01-31 "`,
		`"2026\u002d01-31"`, `"2026-01-31T10:20:30Z"`, `"2026-01-31T23:30:00-05:00"`,
		`"\u0032026-01-31"`, `""`, `"abcdefghij"`, `null`, `20260131`, `true`,
	}
	for _, in := range inputs {
		var got Date
		var want referenceDate
		gotErr := json.Unmarshal([]byte(in), &got)
		wantErr := json.Unmarshal([]byte(in), &want)
		if (gotErr != nil) != (wantErr != nil) {
			t.Errorf("%s: error %v, reference %v", in, gotErr, wantErr)
			continue
		}
		if !got.Equal(want.Time) {
			t.Errorf("%s: decoded %v, reference %v", in, got.Time, want.Time)
		}
	}
	for _, d := range []time.Time{
		time.Date(2026, 1, 31, 0, 0, 0, 0, time.UTC), time.Date(1, 1, 1, 0, 0, 0, 0, time.UTC),
		time.Date(9999, 12, 31, 0, 0, 0, 0, time.UTC), time.Date(12345, 6, 7, 0, 0, 0, 0, time.UTC),
		time.Date(-44, 3, 15, 0, 0, 0, 0, time.UTC), time.Date(2026, 5, 6, 23, 59, 0, 0, time.FixedZone("x", 3600)),
	} {
		got, err := json.Marshal(Date{d})
		if err != nil {
			t.Fatal(err)
		}
		want, err := json.Marshal(referenceDate{d})
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != string(want) {
			t.Errorf("%v: encoded %s, reference %s", d, got, want)
		}
	}
}

func BenchmarkDateJSON(b *testing.B) {
	d := NewDate(1984, 3, 2)
	enc := []byte(`"1984-03-02"`)
	b.Run("marshal", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if _, err := d.MarshalJSON(); err != nil {
				b.Fatal(err)
			}
		}
	})
	b.Run("unmarshal", func(b *testing.B) {
		b.ReportAllocs()
		var got Date
		for b.Loop() {
			if err := got.UnmarshalJSON(enc); err != nil {
				b.Fatal(err)
			}
		}
	})
}

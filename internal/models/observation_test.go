package models

import (
	"encoding/json"
	"testing"
)

func TestQuantityKeepsAZeroValue(t *testing.T) {
	zero, five := 0.0, 5.0
	tests := []struct {
		name string
		q    Quantity
		want string
	}{
		{"zero", Quantity{Value: &zero, Unit: "mg"}, `{"value":0,"unit":"mg"}`},
		{"non-zero, as before", Quantity{Value: &five, Unit: "mg"}, `{"value":5,"unit":"mg"}`},
		{"no value, as before", Quantity{Unit: "mg"}, `{"unit":"mg"}`},
	}
	for _, tt := range tests {
		got, err := json.Marshal(tt.q)
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != tt.want {
			t.Errorf("%s: %s, want %s", tt.name, got, tt.want)
		}
	}

	// Decoding tells a zero apart from a missing value.
	var r Range
	if err := json.Unmarshal([]byte(`{"low":{"value":0,"unit":"mmol/L"},"high":{"unit":"mmol/L"}}`), &r); err != nil {
		t.Fatal(err)
	}
	if r.Low.Value == nil || *r.Low.Value != 0 || r.High.Value != nil {
		t.Errorf("decoded range = low %v, high %v", r.Low.Value, r.High.Value)
	}
	if got, _ := json.Marshal(r); string(got) != `{"low":{"value":0,"unit":"mmol/L"},"high":{"unit":"mmol/L"}}` {
		t.Errorf("re-encoded range = %s", got)
	}
}

func TestGetDisplayValue(t *testing.T) {
	zero := 0.0
	tests := []struct {
		q    *Quantity
		want string
	}{
		{&Quantity{Value: &zero, Unit: "mg"}, "0.00 mg"},
		{&Quantity{Value: &zero, Code: "mg"}, "0.00 mg"},
		{&Quantity{Value: &zero}, "0.00"},
		{&Quantity{Unit: "mg"}, "0.00 mg"},
	}
	for _, tt := range tests {
		o := Observation{ValueQuantity: tt.q}
		if got := o.GetDisplayValue(); got != tt.want {
			t.Errorf("GetDisplayValue(%+v) = %q, want %q", tt.q, got, tt.want)
		}
	}
}

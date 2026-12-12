package store

import (
	"errors"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestMigrationsAreOrderedAndNamed(t *testing.T) {
	ms, err := Migrations()
	if err != nil {
		t.Fatal(err)
	}
	if len(ms) == 0 {
		t.Fatal("no migrations embedded")
	}
	for i, m := range ms {
		if m.Name == "" || m.SQL == "" {
			t.Errorf("migration %d is empty", m.Version)
		}
		if i > 0 && ms[i-1].Version >= m.Version {
			t.Errorf("migrations out of order: %d before %d", ms[i-1].Version, m.Version)
		}
	}
}

func TestNormaliseTelecom(t *testing.T) {
	tests := []struct{ system, in, want string }{
		{"phone", "+1 (555) 010-0200", "+15550100200"},
		{"phone", "555 0100", "5550100"},
		{"sms", "1+2", "12"},
		{"email", "  Jane.Doe@Example.COM ", "jane.doe@example.com"},
		{"url", "HTTPS://example.org", "https://example.org"},
	}
	for _, tt := range tests {
		if got := NormaliseTelecom(tt.system, tt.in); got != tt.want {
			t.Errorf("NormaliseTelecom(%q, %q) = %q, want %q", tt.system, tt.in, got, tt.want)
		}
	}
}

func TestNormaliseName(t *testing.T) {
	if got := NormaliseName("  van der   BERG "); got != "van der berg" {
		t.Errorf("NormaliseName = %q", got)
	}
}

func TestConfigureSessions(t *testing.T) {
	pc, err := pgxpool.ParseConfig("postgres://app@127.0.0.1/healthhub")
	if err != nil {
		t.Fatal(err)
	}
	configureSessions(pc)
	params := pc.ConnConfig.RuntimeParams
	if params["plan_cache_mode"] != "force_custom_plan" || params["timezone"] != "UTC" ||
		params["application_name"] != "healthhub" || pc.AfterConnect == nil {
		t.Errorf("defaults = %v", params)
	}

	// Settings in the connection string win.
	pc, err = pgxpool.ParseConfig("postgres://app@127.0.0.1/healthhub?plan_cache_mode=auto&application_name=api")
	if err != nil {
		t.Fatal(err)
	}
	configureSessions(pc)
	if got := pc.ConnConfig.RuntimeParams; got["plan_cache_mode"] != "auto" || got["application_name"] != "api" {
		t.Errorf("overrides = %v", got)
	}
}

func TestOrderBy(t *testing.T) {
	keys := map[string]sortColumn{"createdAt": {expr: "created_at"}, "lastLoginAt": {expr: "last_login_at", nullable: true}}
	tests := []struct {
		s    Sort
		want string
	}{
		{Sort{}, " ORDER BY email"},
		{Sort{Key: "createdAt"}, " ORDER BY created_at ASC, id"},
		{Sort{Key: "createdAt", Desc: true}, " ORDER BY created_at DESC, id"},
		{Sort{Key: "lastLoginAt", Desc: true}, " ORDER BY last_login_at DESC NULLS LAST, id"},
	}
	for _, tt := range tests {
		got, err := orderBy(tt.s, keys, "email")
		if err != nil || got != tt.want {
			t.Errorf("orderBy(%+v) = %q, %v; want %q", tt.s, got, err, tt.want)
		}
	}
	for _, key := range []string{"email", "created_at", "createdAt; DROP TABLE users", "id"} {
		if _, err := orderBy(Sort{Key: key}, keys, "email"); !errors.Is(err, ErrUnknownSortKey) {
			t.Errorf("orderBy(%q): err = %v, want ErrUnknownSortKey", key, err)
		}
	}
}

package auth

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// A remembered token must be accepted or rejected exactly when a full
// verification would accept or reject it, on both sides of every boundary
// of its validity period.
func TestVerifiedTokensMatchFullVerification(t *testing.T) {
	issued := time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)
	m := newTestManager(t)
	m.now = func() time.Time { return issued }
	tok, exp, err := m.Issue(Principal{UserID: "u-1", Email: "a@example.org", Roles: []Role{RoleNurse}, TokenVersion: 2})
	if err != nil {
		t.Fatal(err)
	}
	// Remember the token.
	if _, err := m.Verify(tok); err != nil {
		t.Fatal(err)
	}
	if m.verified.len() != 1 {
		t.Fatalf("cache holds %d tokens, want 1", m.verified.len())
	}

	ns := time.Nanosecond
	for _, at := range []time.Time{
		issued.Add(-clockSkew - ns), issued.Add(-clockSkew), issued, issued.Add(time.Minute),
		exp.Add(clockSkew - ns), exp.Add(clockSkew), exp.Add(clockSkew + ns), exp.Add(time.Hour),
	} {
		m.now = func() time.Time { return at }
		fresh := newTestManager(t)
		fresh.now = m.now
		want, wantErr := fresh.Verify(tok)
		got, err := m.Verify(tok)
		if !errors.Is(err, wantErr) {
			t.Errorf("at %s: err = %v, full verification gives %v", at.Sub(issued), err, wantErr)
			continue
		}
		if err == nil && (got.UserID != want.UserID || got.Email != want.Email ||
			!slices.Equal(got.Roles, want.Roles) || got.TokenVersion != want.TokenVersion) {
			t.Errorf("at %s: principal %+v, full verification gives %+v", at.Sub(issued), got, want)
		}
	}
}

func TestVerifiedTokensAreNotShared(t *testing.T) {
	m := newTestManager(t)
	tok, _, err := m.Issue(Principal{UserID: "u-1", Roles: []Role{RoleNurse, RoleLabTech}, TokenVersion: 1})
	if err != nil {
		t.Fatal(err)
	}
	first, err := m.Verify(tok)
	if err != nil {
		t.Fatal(err)
	}
	first.Roles[0] = RoleAdmin
	second, err := m.Verify(tok)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(second.Roles, []Role{RoleNurse, RoleLabTech}) {
		t.Fatalf("roles = %v after a caller changed an earlier result", second.Roles)
	}
}

// Only tokens that pass are remembered, and a token differing from a
// remembered one in any byte is verified in full.
func TestVerifiedTokensRememberOnlyValidTokens(t *testing.T) {
	m := newTestManager(t)
	tok, _, err := m.Issue(Principal{UserID: "u-1", TokenVersion: 1})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m.Verify(tok); err != nil {
		t.Fatal(err)
	}
	head, sig, _ := strings.Cut(tok, ".")
	// The first character of the signature carries six bits of it. (The
	// last carries only four, and changing just the other two gives a
	// different string with the same signature, which full verification
	// accepts too.)
	cut := strings.LastIndex(tok, ".") + 1
	other := "A"
	if tok[cut] == 'A' {
		other = "B"
	}
	tampered := []string{
		tok[:cut] + other + tok[cut+1:],
		tok + "x",
		tok[:len(tok)-1],
		head + "." + strings.ToUpper(sig),
		sign(t, jwt.SigningMethodHS256, []byte(strings.Repeat("x", 32)), &claims{RegisteredClaims: jwt.RegisteredClaims{
			Subject: "u-1", Issuer: "healthhub", Audience: jwt.ClaimStrings{"healthhub-api"},
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
		}}),
	}
	for _, bad := range tampered {
		for range 2 {
			if _, err := m.Verify(bad); !errors.Is(err, ErrInvalidToken) {
				t.Errorf("Verify(%q) err = %v, want ErrInvalidToken", bad, err)
			}
		}
	}
	if n := m.verified.len(); n != 1 {
		t.Fatalf("cache holds %d tokens, want only the valid one", n)
	}
}

func TestVerifiedTokensAreBounded(t *testing.T) {
	m := newTestManager(t)
	m.verified = newVerifiedTokens(8)
	var toks []string
	for i := range 20 {
		tok, _, err := m.Issue(Principal{UserID: fmt.Sprintf("u-%d", i), TokenVersion: 1})
		if err != nil {
			t.Fatal(err)
		}
		toks = append(toks, tok)
		if _, err := m.Verify(tok); err != nil {
			t.Fatal(err)
		}
		if n := m.verified.len(); n > 8 {
			t.Fatalf("cache holds %d tokens, limit 8", n)
		}
	}
	// Dropped tokens are verified in full again.
	for i, tok := range toks {
		p, err := m.Verify(tok)
		if err != nil || p.UserID != fmt.Sprintf("u-%d", i) {
			t.Fatalf("token %d: %+v, %v", i, p, err)
		}
	}
}

func BenchmarkVerify(b *testing.B) {
	m, err := NewTokenManager(TokenConfig{Secret: testSecret, Issuer: "healthhub", Audience: "healthhub-api", TTL: time.Hour})
	if err != nil {
		b.Fatal(err)
	}
	tok, _, err := m.Issue(Principal{UserID: "0b6f2a5e-8d4c-4f61-9a0e-6c1d2b3a4f50", Email: "a@example.org",
		Roles: []Role{RoleAdmin}, TokenVersion: 1})
	if err != nil {
		b.Fatal(err)
	}
	b.Run("remembered", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if _, err := m.Verify(tok); err != nil {
				b.Fatal(err)
			}
		}
	})
	b.Run("full", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if _, _, err := m.parse(tok); err != nil {
				b.Fatal(err)
			}
		}
	})
}

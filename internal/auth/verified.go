package auth

import (
	"crypto/sha256"
	"slices"
	"sync"
	"time"
)

// maxVerifiedTokens bounds the verified token cache. It is far more than
// the tokens of one deployment's signed-in staff.
const maxVerifiedTokens = 4096

// verifiedTokens remembers the tokens that passed verification, so the
// requests a client sends with one token do not each decode its JSON and
// check its signature again. That work depends only on the token's bytes,
// the secret and the configuration, which are fixed for the life of the
// process, and on the time, which is checked again on every use. Tokens
// are keyed by their SHA-256 digest; the tokens themselves are not kept.
//
// Revocation is not affected: Authenticate still loads the account on
// every request and rejects tokens of deactivated accounts and tokens
// whose version is out of date.
type verifiedTokens struct {
	mu      sync.Mutex
	entries map[[sha256.Size]byte]verifiedToken
	max     int
}

// verifiedToken is a principal and the times its token is accepted:
// from validFrom up to, not including, validUntil, as the parser's checks
// of nbf, iat and exp with the clock skew allowance would decide.
type verifiedToken struct {
	principal  Principal
	validFrom  time.Time
	validUntil time.Time
}

func newVerifiedTokens(limit int) *verifiedTokens {
	return &verifiedTokens{entries: map[[sha256.Size]byte]verifiedToken{}, max: limit}
}

// lookup returns the principal of a token verified before. found reports
// whether the token is known; ok whether it is accepted at now.
func (v *verifiedTokens) lookup(key [sha256.Size]byte, now time.Time) (p Principal, found, ok bool) {
	v.mu.Lock()
	e, found := v.entries[key]
	v.mu.Unlock()
	if !found {
		return Principal{}, false, false
	}
	if now.Before(e.validFrom) || !now.Before(e.validUntil) {
		return Principal{}, true, false
	}
	// Callers get their own roles slice, as from a fresh verification.
	p = e.principal
	p.Roles = slices.Clone(p.Roles)
	return p, true, true
}

// add remembers a verified token. When the cache is full it first drops
// the tokens that have expired, and if that is not enough, all of them.
func (v *verifiedTokens) add(key [sha256.Size]byte, e verifiedToken, now time.Time) {
	e.principal.Roles = slices.Clone(e.principal.Roles)
	v.mu.Lock()
	defer v.mu.Unlock()
	if len(v.entries) >= v.max {
		for k, old := range v.entries {
			if !now.Before(old.validUntil) {
				delete(v.entries, k)
			}
		}
		if len(v.entries) >= v.max {
			clear(v.entries)
		}
	}
	v.entries[key] = e
}

func (v *verifiedTokens) len() int {
	v.mu.Lock()
	defer v.mu.Unlock()
	return len(v.entries)
}

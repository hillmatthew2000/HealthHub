package handlers

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/hillmatthew2000/HealthHub/internal/auth"
	"github.com/hillmatthew2000/HealthHub/internal/models"
	"github.com/hillmatthew2000/HealthHub/internal/store"
)

// usersByGet is a UserStore that only answers Get.
type usersByGet struct {
	UserStore
	user *models.User
	err  error
}

func (u usersByGet) Get(context.Context, uuid.UUID) (*models.User, error) { return u.user, u.err }

// usersByTokenState also answers TokenState; Get must then not be used.
type usersByTokenState struct {
	usersByGet
}

func (u usersByTokenState) Get(context.Context, uuid.UUID) (*models.User, error) {
	return nil, errors.New("Get called although TokenState is available")
}

func (u usersByTokenState) TokenState(context.Context, uuid.UUID) (bool, int, error) {
	if u.err != nil {
		return false, 0, u.err
	}
	return u.user.Active, u.user.TokenVersion, nil
}

// AccountLookup gives the same answers whether the store offers
// TokenState or only Get.
func TestAccountLookup(t *testing.T) {
	boom := errors.New("boom")
	cases := []struct {
		name    string
		user    *models.User
		err     error
		userID  string
		want    auth.Account
		wantErr error
	}{
		{"active", &models.User{Active: true, TokenVersion: 3}, nil, uuid.NewString(), auth.Account{Active: true, TokenVersion: 3}, nil},
		{"inactive", &models.User{TokenVersion: 1}, nil, uuid.NewString(), auth.Account{TokenVersion: 1}, nil},
		{"missing", nil, store.ErrNotFound, uuid.NewString(), auth.Account{}, auth.ErrUnknownAccount},
		{"failing", nil, boom, uuid.NewString(), auth.Account{}, boom},
		{"not a UUID", nil, nil, "u-1", auth.Account{}, auth.ErrUnknownAccount},
	}
	for _, c := range cases {
		byGet := usersByGet{user: c.user, err: c.err}
		for name, users := range map[string]UserStore{"Get": byGet, "TokenState": usersByTokenState{byGet}} {
			got, err := AccountLookup{Users: users}.Account(context.Background(), c.userID)
			if !errors.Is(err, c.wantErr) || got != c.want {
				t.Errorf("%s via %s: %+v, %v; want %+v, %v", c.name, name, got, err, c.want, c.wantErr)
			}
		}
	}
}

package roles

import (
	"context"
	"errors"
	"testing"
)

type memoryStore struct {
	rows []OverrideRow
}

func (store *memoryStore) Read(_ context.Context, _ Actor, _ Scope, _ []RoleKey) ([]OverrideRow, error) {
	return append([]OverrideRow(nil), store.rows...), nil
}

func (store *memoryStore) Replace(
	_ context.Context,
	_ Actor,
	_ Scope,
	_ RoleKey,
	desired []OverrideRow,
	check func([]OverrideRow) (bool, error),
) ([]OverrideRow, error) {
	mutate, err := check(append([]OverrideRow(nil), store.rows...))
	if err != nil {
		return nil, err
	}
	if mutate {
		store.rows = append([]OverrideRow(nil), desired...)
	}
	return append([]OverrideRow(nil), store.rows...), nil
}

func newTestService(t *testing.T) (*Service, *memoryStore) {
	t.Helper()
	registry, err := NewRegistry()
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{}
	return NewService(registry, store), store
}

func TestListHidesHigherAuthorityRoles(t *testing.T) {
	service, _ := newTestService(t)
	page, err := service.List(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, Scope{ScopeType: ScopePlatform})
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 3 {
		t.Fatalf("visible roles = %d, want 3", len(page.Items))
	}
	for _, item := range page.Items {
		if item.Key == RolePlatformAdmin || item.Key == RoleNetworkAdmin {
			t.Fatalf("hidden authority role %q was exposed", item.Key)
		}
	}
	if _, err := service.Get(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, Scope{ScopeType: ScopePlatform}, RolePlatformAdmin); !errors.Is(err, ErrRoleNotFound) {
		t.Fatalf("Platform role lookup error = %v", err)
	}
}

func TestHigherRolesAlwaysIncludeLowerRoleAccess(t *testing.T) {
	registry, err := NewRegistry(Contribution{
		Owner:  "guest-feature",
		Groups: []GroupDefinition{{Key: "guest-feature.access", Name: "Guest access", Description: "Temporary access.", Order: 400}},
		Capabilities: []CapabilityDefinition{{
			Key: "guest-feature.view", GroupKey: "guest-feature.access", Name: "View", Description: "View temporary content.",
			Scopes: []ScopeType{ScopeSite}, Defaults: map[RoleKey][]Action{RoleGuest: {ActionRead}},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{rows: []OverrideRow{{
		Scope: Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}, RoleKey: RoleUser,
		CapabilityKey: "guest-feature.view", Action: ActionRead, Effect: false, HasCapability: true,
	}}}
	service := NewService(registry, store)
	scope := Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}
	detail, err := service.Get(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, scope, RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	state := findCapability(t, detail, "guest-feature.view").Actions.Read
	if !state.Effective || state.ExactState != StateDeny {
		t.Fatalf("User must retain Guest access despite its direct deny: %#v", state)
	}
	allowed, err := service.Allowed(context.Background(), Actor{UserID: "8", NetworkID: "2"}, scope, "guest-feature.view", ActionRead)
	if err != nil || !allowed {
		t.Fatalf("User did not inherit Guest access: allowed=%t error=%v", allowed, err)
	}
}

func TestReservedAdministratorCannotBeChanged(t *testing.T) {
	service, _ := newTestService(t)
	_, err := service.Update(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, RoleAdmin, UpdateInput{Scope: Scope{ScopeType: ScopePlatform}})
	if !errors.Is(err, ErrReservedRole) {
		t.Fatalf("reserved update error = %v", err)
	}
}

func TestOverrideResolutionAndRetrySafeUpdate(t *testing.T) {
	service, store := newTestService(t)
	actor := Actor{UserID: "1", PlatformAdmin: true}
	scope := Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}
	detail, err := service.Get(context.Background(), actor, scope, RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	updates := detailUpdates(detail)
	for index := range updates {
		if updates[index].Key == "core.posts" {
			updates[index].Actions.Read = StateDeny
		}
	}
	updated, err := service.Update(context.Background(), actor, RoleUser, UpdateInput{
		Scope: scope, Revision: detail.Revision, Capabilities: updates,
	})
	if err != nil {
		t.Fatal(err)
	}
	posts := findCapability(t, updated, "core.posts")
	if posts.Actions.Read.Effective || posts.Actions.Read.ExactState != StateDeny || posts.Actions.Read.Source != "site" {
		t.Fatalf("posts read state = %#v", posts.Actions.Read)
	}
	if _, err := service.Update(context.Background(), actor, RoleUser, UpdateInput{
		Scope: scope, Revision: detail.Revision, Capabilities: updates,
	}); err != nil {
		t.Fatalf("retry-safe replay failed: %v", err)
	}
	if len(store.rows) != 1 {
		t.Fatalf("stored overrides = %d, want 1", len(store.rows))
	}
	changed := append([]CapabilityUpdate(nil), updates...)
	for index := range changed {
		if changed[index].Key == "core.pages" {
			changed[index].Actions.Read = StateDeny
		}
	}
	if _, err := service.Update(context.Background(), actor, RoleUser, UpdateInput{
		Scope: scope, Revision: detail.Revision, Capabilities: changed,
	}); !errors.Is(err, ErrRevisionConflict) {
		t.Fatalf("stale revision error = %v", err)
	}
}

func TestResolutionSeparatesExactDecisionFromInheritedResult(t *testing.T) {
	service, store := newTestService(t)
	scope := Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}
	store.rows = []OverrideRow{
		{
			Scope: Scope{ScopeType: ScopePlatform}, RoleKey: RoleUser,
			CapabilityKey: "core.directory", Action: ActionRead, Effect: false, HasCapability: true,
		},
		{
			Scope: scope, RoleKey: RoleUser,
			CapabilityKey: "core.directory", Action: ActionRead, Effect: true, HasCapability: true,
		},
	}
	detail, err := service.Get(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, scope, RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	state := findCapability(t, detail, "core.directory").Actions.Read
	if !state.Effective || state.ExactState != StateAllow || state.Source != "site" {
		t.Fatalf("exact directory state = %#v", state)
	}
	if state.InheritedEffective || state.InheritedSource != "platform" {
		t.Fatalf("inherited directory state = %#v", state)
	}
}

func TestAllowedUsesUserPolicyAndAuthorityBypass(t *testing.T) {
	service, store := newTestService(t)
	scope := Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}
	store.rows = []OverrideRow{{
		Scope: scope, RoleKey: RoleUser, CapabilityKey: "core.directory",
		Action: ActionRead, Effect: false, HasCapability: true,
	}}
	allowed, err := service.Allowed(context.Background(), Actor{UserID: "8", NetworkID: "2"}, scope, "core.directory", ActionRead)
	if err != nil || allowed {
		t.Fatalf("standard user allowed = %t, error = %v", allowed, err)
	}
	allowed, err = service.Allowed(context.Background(), Actor{UserID: "9", NetworkID: "2", NetworkAdmin: true}, scope, "core.directory", ActionRead)
	if err != nil || !allowed {
		t.Fatalf("Network authority bypass allowed = %t, error = %v", allowed, err)
	}
}

func detailUpdates(detail RoleDetail) []CapabilityUpdate {
	updates := make([]CapabilityUpdate, 0, detail.CapabilityCount)
	for _, group := range detail.Groups {
		for _, capability := range group.Capabilities {
			updates = append(updates, CapabilityUpdate{Key: capability.Key, Actions: ActionOverrides{
				Read: capability.Actions.Read.ExactState, Write: capability.Actions.Write.ExactState,
				Edit: capability.Actions.Edit.ExactState, Delete: capability.Actions.Delete.ExactState,
			}})
		}
	}
	return updates
}

func findCapability(t *testing.T, detail RoleDetail, key string) CapabilityItem {
	t.Helper()
	for _, group := range detail.Groups {
		for _, capability := range group.Capabilities {
			if capability.Key == key {
				return capability
			}
		}
	}
	t.Fatalf("capability %q not found", key)
	return CapabilityItem{}
}

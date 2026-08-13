package roles

import (
	"context"
	"errors"
	"testing"
)

type memoryStore struct {
	rows        []OverrideRow
	definitions []DefinitionRow
	assignments map[string]RoleKey
}

func (store *memoryStore) Read(_ context.Context, _ Actor, _ Scope, _ []RoleKey) ([]OverrideRow, error) {
	return append([]OverrideRow(nil), store.rows...), nil
}

func (store *memoryStore) ReadDefinitions(_ context.Context, _ Actor, _ Scope) ([]DefinitionRow, error) {
	if len(store.definitions) == 0 {
		return []DefinitionRow{
			{Scope: Scope{ScopeType: ScopePlatform}, RoleKey: RoleUser, State: "defined", Name: "User", Description: "Standard signed-in access.", BaseRoleKey: RoleGuest, Default: true},
			{Scope: Scope{ScopeType: ScopePlatform}, RoleKey: RoleGuest, State: "defined", Name: "Guest", Description: "Temporary access."},
		}, nil
	}
	return append([]DefinitionRow(nil), store.definitions...), nil
}
func (store *memoryStore) CreateDefinition(_ context.Context, _ Actor, definition DefinitionRow) error {
	for _, row := range store.definitions {
		if row.Scope == definition.Scope && row.RoleKey == definition.RoleKey {
			return ErrRoleConflict
		}
	}
	store.definitions = append(store.definitions, definition)
	return nil
}
func (store *memoryStore) UpdateDefinition(_ context.Context, _ Actor, definition DefinitionRow) error {
	for index, row := range store.definitions {
		if row.Scope == definition.Scope && row.RoleKey == definition.RoleKey {
			store.definitions[index] = definition
			return nil
		}
	}
	store.definitions = append(store.definitions, definition)
	return nil
}
func (store *memoryStore) DeleteDefinitions(_ context.Context, _ Actor, scope Scope, keys []RoleKey) error {
	for _, key := range keys {
		store.definitions = append(store.definitions, DefinitionRow{Scope: scope, RoleKey: key, State: "deleted"})
	}
	return nil
}
func (store *memoryStore) DefinitionUsage(_ context.Context, _ Actor, _ Scope, key RoleKey) (int64, int64, error) {
	var count int64
	for _, value := range store.assignments {
		if value == key {
			count++
		}
	}
	return count, 0, nil
}
func (store *memoryStore) AssignedRole(_ context.Context, actor Actor, _ Scope) (RoleKey, error) {
	return store.assignments[actor.UserID], nil
}
func (store *memoryStore) Assign(_ context.Context, _ Actor, _ Scope, key RoleKey, ids []string) error {
	if store.assignments == nil {
		store.assignments = map[string]RoleKey{}
	}
	for _, id := range ids {
		store.assignments[id] = key
	}
	return nil
}

func (store *memoryStore) Replace(
	_ context.Context,
	_ Actor,
	definition DefinitionRow,
	desired []OverrideRow,
	check func([]OverrideRow) (bool, error),
) ([]OverrideRow, error) {
	mutate, err := check(append([]OverrideRow(nil), store.rows...))
	if err != nil {
		return nil, err
	}
	if mutate {
		store.rows = append([]OverrideRow(nil), desired...)
		_ = store.UpdateDefinition(context.Background(), Actor{}, definition)
	}
	return append([]OverrideRow(nil), store.rows...), nil
}

func newTestService(t *testing.T) (*Service, *memoryStore) {
	t.Helper()
	registry, err := NewRegistry()
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{definitions: []DefinitionRow{
		{Scope: Scope{ScopeType: ScopePlatform}, RoleKey: RoleUser, State: "defined", Name: "User", Description: "Standard signed-in access.", BaseRoleKey: RoleGuest, Default: true},
		{Scope: Scope{ScopeType: ScopePlatform}, RoleKey: RoleGuest, State: "defined", Name: "Guest", Description: "Temporary access."},
	}, assignments: map[string]RoleKey{}}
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
			Scopes: []ScopeType{ScopeSite}, Actions: actions("view"), Defaults: map[RoleKey][]Action{RoleGuest: {Action("view")}},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{rows: []OverrideRow{{
		Scope: Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}, RoleKey: RoleUser,
		CapabilityKey: "guest-feature.view", Action: Action("view"), Effect: false, HasCapability: true,
	}}}
	service := NewService(registry, store)
	scope := Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}
	detail, err := service.Get(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, scope, RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	state := findAction(t, findCapability(t, detail, "guest-feature.view"), "view")
	if !state.Effective || state.ExactState != StateDeny {
		t.Fatalf("User must retain Guest access despite its direct deny: %#v", state)
	}
	allowed, err := service.Allowed(context.Background(), Actor{UserID: "8", NetworkID: "2"}, scope, "guest-feature.view", Action("view"))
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
			setActionUpdate(t, &updates[index], "read_own", StateDeny)
		}
	}
	updated, err := service.Update(context.Background(), actor, RoleUser, UpdateInput{
		Scope: scope, Revision: detail.Revision, Capabilities: updates,
	})
	if err != nil {
		t.Fatal(err)
	}
	posts := findCapability(t, updated, "core.posts")
	postState := findAction(t, posts, "read_own")
	if postState.Effective || postState.ExactState != StateDeny || postState.Source != "site" {
		t.Fatalf("posts read state = %#v", postState)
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
			setActionUpdate(t, &changed[index], "read_own", StateDeny)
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
			CapabilityKey: "core.directory", Action: Action("view"), Effect: false, HasCapability: true,
		},
		{
			Scope: scope, RoleKey: RoleUser,
			CapabilityKey: "core.directory", Action: Action("view"), Effect: true, HasCapability: true,
		},
	}
	detail, err := service.Get(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, scope, RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	state := findAction(t, findCapability(t, detail, "core.directory"), "view")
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
		Action: Action("view"), Effect: false, HasCapability: true,
	}}
	allowed, err := service.Allowed(context.Background(), Actor{UserID: "8", NetworkID: "2"}, scope, "core.directory", Action("view"))
	if err != nil || allowed {
		t.Fatalf("standard user allowed = %t, error = %v", allowed, err)
	}
	allowed, err = service.Allowed(context.Background(), Actor{UserID: "9", NetworkID: "2", NetworkAdmin: true}, scope, "core.directory", Action("view"))
	if err != nil || !allowed {
		t.Fatalf("Network authority bypass allowed = %t, error = %v", allowed, err)
	}
}

func TestAuthorityBypassValidatesCapabilityAndNetwork(t *testing.T) {
	service, _ := newTestService(t)
	scope := Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}
	allowed, err := service.Allowed(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, scope, "unknown.capability", Action("view"))
	if err != nil || allowed {
		t.Fatalf("unknown capability allowed=%t err=%v", allowed, err)
	}
	allowed, err = service.Allowed(context.Background(), Actor{UserID: "2", NetworkID: "9", NetworkAdmin: true}, scope, "core.pages", Action("read_own"))
	if !errors.Is(err, ErrForbiddenScope) || allowed {
		t.Fatalf("cross-network allowed=%t err=%v", allowed, err)
	}
	allowed, err = service.Allowed(context.Background(), Actor{UserID: "2", NetworkID: "2", NetworkAdmin: true}, Scope{ScopeType: ScopePlatform}, "core.networks", Action("view"))
	if !errors.Is(err, ErrForbiddenScope) || allowed {
		t.Fatalf("platform scope allowed=%t err=%v", allowed, err)
	}
}

func TestHigherAuthorityManagesEveryLowerAdministrationScope(t *testing.T) {
	service, _ := newTestService(t)
	platformAdmin := Actor{UserID: "1", PlatformAdmin: true}
	networkAdmin := Actor{UserID: "2", NetworkID: "2", NetworkAdmin: true}
	network := Scope{ScopeType: ScopeNetwork, NetworkID: "2"}
	site := Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}

	if _, err := service.List(context.Background(), platformAdmin, network); err != nil {
		t.Fatalf("Platform Admin could not manage Network roles: %v", err)
	}
	if _, err := service.List(context.Background(), platformAdmin, site); err != nil {
		t.Fatalf("Platform Admin could not manage Site roles: %v", err)
	}
	if _, err := service.List(context.Background(), networkAdmin, site); err != nil {
		t.Fatalf("Network Admin could not manage Site roles: %v", err)
	}
	allowed, err := service.Allowed(context.Background(), platformAdmin, site, "core.posts", Action("publish"))
	if err != nil || !allowed {
		t.Fatalf("Platform Admin lower-scope capability allowed=%t err=%v", allowed, err)
	}
	allowed, err = service.Allowed(context.Background(), networkAdmin, site, "core.posts", Action("publish"))
	if err != nil || !allowed {
		t.Fatalf("Network Admin lower-scope capability allowed=%t err=%v", allowed, err)
	}
}

func TestUnassignedActorUsesEffectiveDefaultRole(t *testing.T) {
	service, store := newTestService(t)
	store.definitions[0].Default = false
	store.definitions = append(store.definitions, DefinitionRow{Scope: Scope{ScopeType: ScopePlatform}, RoleKey: "custom.member", State: "defined", Name: "Member", Description: "Default members.", BaseRoleKey: RoleGuest, Default: true})
	store.rows = []OverrideRow{{Scope: Scope{ScopeType: ScopePlatform}, RoleKey: "custom.member", CapabilityKey: "core.directory", Action: Action("view"), Effect: true, HasCapability: true}}
	allowed, err := service.Allowed(context.Background(), Actor{UserID: "42", NetworkID: "2"}, Scope{ScopeType: ScopeNetwork, NetworkID: "2"}, "core.directory", Action("view"))
	if err != nil || !allowed {
		t.Fatalf("default custom role allowed=%t err=%v", allowed, err)
	}
}

func TestCustomGuestBaseDoesNotInheritUser(t *testing.T) {
	service, store := newTestService(t)
	store.definitions = append(store.definitions, DefinitionRow{Scope: Scope{ScopeType: ScopePlatform}, RoleKey: "custom.visitor", State: "defined", Name: "Visitor", Description: "Visitors.", BaseRoleKey: RoleGuest})
	store.assignments["42"] = "custom.visitor"
	allowed, err := service.Allowed(context.Background(), Actor{UserID: "42", NetworkID: "2"}, Scope{ScopeType: ScopeNetwork, NetworkID: "2"}, "core.directory", Action("view"))
	if err != nil || allowed {
		t.Fatalf("guest based custom inherited user: allowed=%t err=%v", allowed, err)
	}
}

func TestCurrentDefaultCannotBeClearedDirectly(t *testing.T) {
	service, _ := newTestService(t)
	actor := Actor{UserID: "1", PlatformAdmin: true}
	scope := Scope{ScopeType: ScopePlatform}
	detail, err := service.Get(context.Background(), actor, scope, RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.Update(context.Background(), actor, RoleUser, UpdateInput{Scope: scope, Revision: detail.Revision, Name: detail.Name, Description: detail.Description, BaseRoleKey: RoleGuest, Default: false, Capabilities: detailUpdates(detail)})
	if !errors.Is(err, ErrDefaultRole) {
		t.Fatalf("clear default error=%v", err)
	}
}

func TestAdministratorAssignmentIsSiteOnlyAuthority(t *testing.T) {
	service, store := newTestService(t)
	store.assignments["42"] = RoleAdmin
	site := Scope{ScopeType: ScopeSite, NetworkID: "2", SiteID: "3"}
	allowed, err := service.Allowed(context.Background(), Actor{UserID: "42", NetworkID: "2"}, site, "core.posts", Action("publish"))
	if err != nil || !allowed {
		t.Fatalf("site admin allowed=%t err=%v", allowed, err)
	}
	_, err = service.BulkAssign(context.Background(), Actor{UserID: "1", PlatformAdmin: true}, BulkAssignInput{Scope: Scope{ScopeType: ScopeNetwork, NetworkID: "2"}, RoleKey: RoleAdmin, UserIDs: []string{"42"}})
	if !errors.Is(err, ErrRoleNotFound) {
		t.Fatalf("network admin assignment err=%v", err)
	}
	isAdmin, err := service.IsSiteAdministrator(context.Background(), Actor{UserID: "42", NetworkID: "2"}, site)
	if err != nil || !isAdmin {
		t.Fatalf("site administrator=%t err=%v", isAdmin, err)
	}
	_, err = service.IsSiteAdministrator(context.Background(), Actor{UserID: "9", NetworkID: "9", NetworkAdmin: true}, site)
	if !errors.Is(err, ErrForbiddenScope) {
		t.Fatalf("cross-network site admin err=%v", err)
	}
	if _, err := service.List(context.Background(), Actor{UserID: "42", NetworkID: "2"}, site); err != nil {
		t.Fatalf("Site administrator could not manage Site roles: %v", err)
	}
	if _, err := service.List(context.Background(), Actor{UserID: "42", NetworkID: "2"}, Scope{ScopeType: ScopeNetwork, NetworkID: "2"}); !errors.Is(err, ErrForbiddenScope) {
		t.Fatalf("Site administrator Network role management error=%v", err)
	}
}

func detailUpdates(detail RoleDetail) []CapabilityUpdate {
	updates := make([]CapabilityUpdate, 0, detail.CapabilityCount)
	for _, group := range detail.Groups {
		for _, capability := range group.Capabilities {
			actions := make([]ActionUpdate, 0, len(capability.Actions))
			for _, action := range capability.Actions {
				actions = append(actions, ActionUpdate{Key: action.Key, State: action.State.ExactState})
			}
			updates = append(updates, CapabilityUpdate{Key: capability.Key, Actions: actions})
		}
	}
	return updates
}

func findAction(t *testing.T, capability CapabilityItem, key Action) PermissionState {
	t.Helper()
	for _, action := range capability.Actions {
		if action.Key == key {
			return action.State
		}
	}
	t.Fatalf("action %q not found", key)
	return PermissionState{}
}
func setActionUpdate(t *testing.T, capability *CapabilityUpdate, key Action, state OverrideState) {
	t.Helper()
	for index := range capability.Actions {
		if capability.Actions[index].Key == key {
			capability.Actions[index].State = state
			return
		}
	}
	t.Fatalf("action %q not found", key)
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

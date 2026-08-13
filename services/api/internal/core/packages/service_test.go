package packages

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"
)

type memoryStore struct {
	mutex sync.Mutex
	rows  []LifecycleRow
	next  int
}

func (s *memoryStore) Read(_ context.Context, _ Actor, _ Scope) ([]LifecycleRow, error) {
	s.mutex.Lock()
	defer s.mutex.Unlock()
	return append([]LifecycleRow(nil), s.rows...), nil
}

func (s *memoryStore) ReadKeys(_ context.Context, _ Actor, _ Scope, keys []string) ([]LifecycleRow, error) {
	s.mutex.Lock()
	defer s.mutex.Unlock()
	wanted := map[string]bool{}
	for _, key := range keys {
		wanted[key] = true
	}
	rows := make([]LifecycleRow, 0, len(s.rows))
	for _, row := range s.rows {
		if wanted[row.PackageKey] {
			rows = append(rows, row)
		}
	}
	return rows, nil
}

func (s *memoryStore) Change(_ context.Context, _ Actor, scope Scope, _ []string, dependentKeys []string, key string, packageType PackageType, desired LifecycleState, check func([]LifecycleRow, []LifecycleRow) error) ([]LifecycleRow, error) {
	s.mutex.Lock()
	defer s.mutex.Unlock()
	dependent := map[string]bool{}
	for _, dependentKey := range dependentKeys {
		dependent[dependentKey] = true
	}
	descendants := []LifecycleRow{}
	for _, row := range s.rows {
		if (dependent[row.PackageKey] || row.PackageKey == key) &&
			(scope.ScopeType == ScopePlatform && row.NetworkID != "" || scope.ScopeType == ScopeNetwork && row.NetworkID == scope.NetworkID && row.SiteID != "") {
			descendants = append(descendants, row)
		}
	}
	if err := check(append([]LifecycleRow(nil), s.rows...), descendants); err != nil {
		return nil, err
	}
	current := exactRow(s.rows, scope, key)
	unchanged := desired == StateInherit && current == nil || current != nil && current.PackageType == packageType && current.Status == desired
	if unchanged {
		return append([]LifecycleRow(nil), s.rows...), nil
	}
	s.rows = applyState(s.rows, scope, key, packageType, desired)
	if desired != StateInherit {
		s.next++
		for index := range s.rows {
			row := &s.rows[index]
			if row.PackageKey == key && row.NetworkID == scope.NetworkID && row.SiteID == scope.SiteID {
				row.ID = string(rune('0' + s.next))
				row.UpdatedAt = time.Unix(int64(s.next), 0).UTC()
			}
		}
	}
	return append([]LifecycleRow(nil), s.rows...), nil
}

var (
	platformActor = Actor{UserID: "1", PlatformAdmin: true}
	networkActor  = Actor{UserID: "2", NetworkID: "10", NetworkAdmin: true}
	siteScope     = Scope{ScopeType: ScopeSite, NetworkID: "10", SiteID: "20"}
)

func TestNearestScopeWinsAndAbsentDefaultsDisabled(t *testing.T) {
	t.Parallel()
	catalog, _ := NewCatalog(EnglishLanguage())
	store := &memoryStore{rows: []LifecycleRow{
		{ID: "1", PackageKey: "english", PackageType: TypeLanguage, Status: StateEnabled},
		{ID: "2", NetworkID: "10", PackageKey: "english", PackageType: TypeLanguage, Status: StateDisabled},
		{ID: "3", NetworkID: "10", SiteID: "20", PackageKey: "english", PackageType: TypeLanguage, Status: StateEnabled},
	}}
	service := NewService(catalog, store)
	item, err := service.Get(context.Background(), networkActor, siteScope, "english")
	if err != nil {
		t.Fatal(err)
	}
	if item.ExactState != StateEnabled || item.EffectiveState != StateEnabled || item.EffectiveSourceScope == nil || item.EffectiveSourceScope.ScopeType != ScopeSite {
		t.Fatalf("unexpected resolved item: %#v", item)
	}
	store.rows = nil
	item, err = service.Get(context.Background(), networkActor, siteScope, "english")
	if err != nil {
		t.Fatal(err)
	}
	if item.ExactState != StateInherit || item.EffectiveState != StateDisabled || item.EffectiveSourceScope != nil {
		t.Fatalf("unexpected absent resolution: %#v", item)
	}
}

func TestNetworkAdminScopeAuthorization(t *testing.T) {
	t.Parallel()
	catalog, _ := NewCatalog(EnglishLanguage())
	service := NewService(catalog, &memoryStore{})
	for _, scope := range []Scope{
		{ScopeType: ScopePlatform},
		{ScopeType: ScopeNetwork, NetworkID: "11"},
		{ScopeType: ScopeSite, NetworkID: "11", SiteID: "20"},
	} {
		if _, err := service.List(context.Background(), networkActor, ListInput{Scope: scope}); !errors.Is(err, ErrForbiddenScope) {
			t.Fatalf("scope %#v error = %v, want forbidden", scope, err)
		}
	}
	if _, err := service.List(context.Background(), networkActor, ListInput{Scope: siteScope}); err != nil {
		t.Fatalf("same-network Site scope: %v", err)
	}
}

func TestSiteCapabilityActorCannotEscapeSiteScope(t *testing.T) {
	t.Parallel()
	catalog, _ := NewCatalog(EnglishLanguage())
	service := NewService(catalog, &memoryStore{})
	actor := Actor{UserID: "42", NetworkID: "10", SiteAdmin: true}
	if _, err := service.List(context.Background(), actor, ListInput{Scope: siteScope}); err != nil {
		t.Fatalf("exact Site scope: %v", err)
	}
	for _, scope := range []Scope{
		{ScopeType: ScopePlatform},
		{ScopeType: ScopeNetwork, NetworkID: "10"},
		{ScopeType: ScopeSite, NetworkID: "11", SiteID: "20"},
	} {
		if _, err := service.List(context.Background(), actor, ListInput{Scope: scope}); !errors.Is(err, ErrForbiddenScope) {
			t.Fatalf("scope %#v error = %v, want forbidden", scope, err)
		}
	}
}

func TestLifecycleDependenciesAndIdempotentReplay(t *testing.T) {
	t.Parallel()
	base := testModule("base")
	dependent := testModule("dependent", Dependency{Key: "base", Version: ">=1.0.0 <2.0.0"})
	catalog, _ := NewCatalog(base, dependent)
	store := &memoryStore{}
	service := NewService(catalog, store)
	dependentItem, _ := service.Get(context.Background(), networkActor, siteScope, "dependent")
	if _, err := service.Update(context.Background(), networkActor, "dependent", UpdateStateInput{Scope: siteScope, DesiredState: StateEnabled, Revision: dependentItem.Revision}); !errors.Is(err, ErrDependency) {
		t.Fatalf("enable without dependency error = %v", err)
	}
	baseItem, _ := service.Get(context.Background(), networkActor, siteScope, "base")
	baseEnabled, err := service.Update(context.Background(), networkActor, "base", UpdateStateInput{Scope: siteScope, DesiredState: StateEnabled, Revision: baseItem.Revision})
	if err != nil {
		t.Fatal(err)
	}
	// The original request can be retried safely after a lost response.
	replayed, err := service.Update(context.Background(), networkActor, "base", UpdateStateInput{Scope: siteScope, DesiredState: StateEnabled, Revision: baseItem.Revision})
	if err != nil {
		t.Fatalf("idempotent replay: %v", err)
	}
	if replayed.Revision != baseEnabled.Revision {
		t.Fatalf("idempotent replay revision = %q, want %q", replayed.Revision, baseEnabled.Revision)
	}
	dependentItem, _ = service.Get(context.Background(), networkActor, siteScope, "dependent")
	if _, err := service.Update(context.Background(), networkActor, "dependent", UpdateStateInput{Scope: siteScope, DesiredState: StateEnabled, Revision: dependentItem.Revision}); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Update(context.Background(), networkActor, "base", UpdateStateInput{Scope: siteScope, DesiredState: StateDisabled, Revision: baseEnabled.Revision}); !errors.Is(err, ErrDependency) {
		t.Fatalf("disable active dependency error = %v", err)
	}
}

func TestActivationRequiresTransitiveDependencyClosure(t *testing.T) {
	t.Parallel()
	base := testModule("base")
	middle := testModule("middle", Dependency{Key: "base", Version: "1.2.0"})
	top := testModule("top", Dependency{Key: "middle", Version: "1.2.0"})
	catalog, err := NewCatalog(base, middle, top)
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{rows: []LifecycleRow{{
		ID: "1", NetworkID: "10", SiteID: "20", PackageKey: "middle", PackageType: TypeModule, Status: StateEnabled,
	}}}
	service := NewService(catalog, store)
	item, err := service.Get(context.Background(), networkActor, siteScope, "top")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.Update(context.Background(), networkActor, "top", UpdateStateInput{Scope: siteScope, DesiredState: StateEnabled, Revision: item.Revision}); !errors.Is(err, ErrDependency) {
		t.Fatalf("transitive dependency error = %v", err)
	}
}

func TestNetworkDeactivationRejectsActiveSiteDependent(t *testing.T) {
	t.Parallel()
	base := testModule("base")
	dependent := testModule("dependent", Dependency{Key: "base", Version: "1.2.0"})
	catalog, err := NewCatalog(base, dependent)
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{rows: []LifecycleRow{
		{ID: "1", NetworkID: "10", PackageKey: "base", PackageType: TypeModule, Status: StateEnabled},
		{ID: "2", NetworkID: "10", SiteID: "20", PackageKey: "dependent", PackageType: TypeModule, Status: StateEnabled},
	}}
	service := NewService(catalog, store)
	networkScope := Scope{ScopeType: ScopeNetwork, NetworkID: "10"}
	item, err := service.Get(context.Background(), networkActor, networkScope, "base")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.Update(context.Background(), networkActor, "base", UpdateStateInput{
		Scope: networkScope, DesiredState: StateDisabled, Revision: item.Revision,
	}); !errors.Is(err, ErrDependency) {
		t.Fatalf("Network deactivation error = %v", err)
	}
}

func TestNetworkDeactivationAllowsSiteDependentWithSiteDependency(t *testing.T) {
	t.Parallel()
	base := testModule("base")
	dependent := testModule("dependent", Dependency{Key: "base", Version: "1.2.0"})
	catalog, err := NewCatalog(base, dependent)
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{rows: []LifecycleRow{
		{ID: "1", NetworkID: "10", PackageKey: "base", PackageType: TypeModule, Status: StateEnabled},
		{ID: "2", NetworkID: "10", SiteID: "20", PackageKey: "base", PackageType: TypeModule, Status: StateEnabled},
		{ID: "3", NetworkID: "10", SiteID: "20", PackageKey: "dependent", PackageType: TypeModule, Status: StateEnabled},
	}}
	service := NewService(catalog, store)
	networkScope := Scope{ScopeType: ScopeNetwork, NetworkID: "10"}
	item, err := service.Get(context.Background(), networkActor, networkScope, "base")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.Update(context.Background(), networkActor, "base", UpdateStateInput{
		Scope: networkScope, DesiredState: StateDisabled, Revision: item.Revision,
	}); err != nil {
		t.Fatalf("Network deactivation with valid Site override: %v", err)
	}
}

func TestConcurrentLifecycleChangesUseRevision(t *testing.T) {
	t.Parallel()
	catalog, _ := NewCatalog(testModule("sample"))
	service := NewService(catalog, &memoryStore{})
	initial, _ := service.Get(context.Background(), networkActor, siteScope, "sample")
	errorsChannel := make(chan error, 2)
	start := make(chan struct{})
	for _, state := range []LifecycleState{StateEnabled, StateDisabled} {
		state := state
		go func() {
			<-start
			_, err := service.Update(context.Background(), networkActor, "sample", UpdateStateInput{Scope: siteScope, DesiredState: state, Revision: initial.Revision})
			errorsChannel <- err
		}()
	}
	close(start)
	var successes, conflicts int
	for range 2 {
		err := <-errorsChannel
		if err == nil {
			successes++
		} else if errors.Is(err, ErrRevisionConflict) {
			conflicts++
		} else {
			t.Fatalf("unexpected update error: %v", err)
		}
	}
	if successes != 1 || conflicts != 1 {
		t.Fatalf("successes=%d conflicts=%d", successes, conflicts)
	}
}

func TestUnknownDatabasePackageFailsClosedButIsDiagnosable(t *testing.T) {
	t.Parallel()
	catalog, _ := NewCatalog(EnglishLanguage())
	service := NewService(catalog, &memoryStore{rows: []LifecycleRow{{ID: "9", PackageKey: "removed", PackageType: TypeModule, Status: StateEnabled}}})
	item, err := service.Get(context.Background(), platformActor, Scope{ScopeType: ScopePlatform}, "removed")
	if err != nil {
		t.Fatal(err)
	}
	if item.Available || item.EffectiveState != StateDisabled || len(item.Blockers) == 0 || item.Blockers[0].Code != "package_code_unavailable" {
		t.Fatalf("unknown item = %#v", item)
	}
}

func TestNetworkOnlyModuleActivatesAcrossItsSites(t *testing.T) {
	t.Parallel()
	module := testModule("network-module")
	module.Manifest.AllowedScopes = []ScopeType{ScopeNetwork}
	catalog, err := NewCatalog(module)
	if err != nil {
		t.Fatal(err)
	}
	service := NewService(catalog, &memoryStore{rows: []LifecycleRow{{
		ID: "1", NetworkID: "10", PackageKey: "network-module", PackageType: TypeModule, Status: StateEnabled,
	}}})
	active, err := service.Active(context.Background(), Actor{NetworkID: "10"}, siteScope, "network-module")
	if err != nil {
		t.Fatal(err)
	}
	if !active {
		t.Fatal("network-only module was inactive on a Site in its Network")
	}
}

func TestNetworkOnlyModuleIsOmittedFromSiteManagement(t *testing.T) {
	t.Parallel()
	module := testModule("network-module")
	module.Manifest.AllowedScopes = []ScopeType{ScopeNetwork}
	catalog, err := NewCatalog(module)
	if err != nil {
		t.Fatal(err)
	}
	service := NewService(catalog, &memoryStore{})
	page, err := service.List(context.Background(), networkActor, ListInput{Scope: siteScope, Type: TypeModule})
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 0 || page.Page.Total != 0 {
		t.Fatalf("Site package page = %#v", page)
	}
}

func TestNetworkActivationForcesModuleEnabledAcrossSites(t *testing.T) {
	t.Parallel()
	module := testModule("network-forced")
	catalog, err := NewCatalog(module)
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{rows: []LifecycleRow{
		{ID: "1", NetworkID: "10", PackageKey: "network-forced", PackageType: TypeModule, Status: StateEnabled},
		{ID: "2", NetworkID: "10", SiteID: "20", PackageKey: "network-forced", PackageType: TypeModule, Status: StateDisabled},
	}}
	service := NewService(catalog, store)
	item, err := service.Get(context.Background(), networkActor, siteScope, "network-forced")
	if err != nil {
		t.Fatal(err)
	}
	if item.ExactState != StateDisabled || item.EffectiveState != StateEnabled ||
		item.EffectiveSourceScope == nil || item.EffectiveSourceScope.ScopeType != ScopeNetwork {
		t.Fatalf("network-forced item = %#v", item)
	}
	foundNetworkBlocker := false
	for _, blocker := range item.Blockers {
		foundNetworkBlocker = foundNetworkBlocker || blocker.Code == "network_activated"
	}
	if !foundNetworkBlocker {
		t.Fatalf("network-forced blockers = %#v", item.Blockers)
	}
	active, err := service.Active(context.Background(), Actor{NetworkID: "10"}, siteScope, "network-forced")
	if err != nil || !active {
		t.Fatalf("network-forced request gate active=%t error=%v", active, err)
	}
	if _, err := service.Update(context.Background(), networkActor, "network-forced", UpdateStateInput{
		Scope: siteScope, DesiredState: StateDisabled, Revision: item.Revision,
	}); !errors.Is(err, ErrNetworkActivated) {
		t.Fatalf("Site override error = %v", err)
	}
	if _, err := service.Update(context.Background(), networkActor, "network-forced", UpdateStateInput{
		Scope: siteScope, DesiredState: StateInherit, Revision: item.Revision,
	}); !errors.Is(err, ErrNetworkActivated) {
		t.Fatalf("inherit while Network-managed error = %v", err)
	}
}

func TestSiteActivationAppliesWhenNetworkIsNotEnabled(t *testing.T) {
	t.Parallel()
	module := testModule("site-active")
	catalog, err := NewCatalog(module)
	if err != nil {
		t.Fatal(err)
	}
	service := NewService(catalog, &memoryStore{rows: []LifecycleRow{
		{ID: "1", NetworkID: "10", PackageKey: "site-active", PackageType: TypeModule, Status: StateDisabled},
		{ID: "2", NetworkID: "10", SiteID: "20", PackageKey: "site-active", PackageType: TypeModule, Status: StateEnabled},
	}})
	item, err := service.Get(context.Background(), networkActor, siteScope, "site-active")
	if err != nil {
		t.Fatal(err)
	}
	if item.EffectiveState != StateEnabled || item.EffectiveSourceScope == nil || item.EffectiveSourceScope.ScopeType != ScopeSite {
		t.Fatalf("Site activation item = %#v", item)
	}
}

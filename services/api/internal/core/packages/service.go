package packages

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/post"
)

var (
	ErrInvalidInput     = errors.New("invalid package input")
	ErrInvalidScope     = errors.New("invalid package scope")
	ErrForbiddenScope   = errors.New("package scope is forbidden")
	ErrPackageNotFound  = errors.New("package is not available in code")
	ErrRevisionConflict = errors.New("package lifecycle revision conflict")
	ErrDependency       = errors.New("package dependency prevents lifecycle change")
	ErrNetworkActivated = errors.New("network activation controls package state")
)

type Service struct {
	catalog *Catalog
	store   Store
}

func NewService(catalog *Catalog, store Store) *Service {
	return &Service{catalog: catalog, store: store}
}

func (s *Service) List(ctx context.Context, actor Actor, input ListInput) (AdminPage, error) {
	if err := validateActorScope(actor, input.Scope); err != nil {
		return AdminPage{}, err
	}
	rows, err := s.store.Read(ctx, actor, input.Scope)
	if err != nil {
		return AdminPage{}, err
	}
	items := s.items(input.Scope, rows)
	filtered := make([]AdminItem, 0, len(items))
	search := strings.ToLower(strings.TrimSpace(input.Search))
	for _, item := range items {
		if item.Available && !scopeAllowed(item.Manifest, input.Scope.ScopeType) {
			continue
		}
		if input.Type != "" && item.Type != input.Type {
			continue
		}
		if input.State != "" && item.EffectiveState != input.State {
			continue
		}
		if input.Availability == "available" && !item.Available || input.Availability == "unavailable" && item.Available {
			continue
		}
		if search != "" && !strings.Contains(strings.ToLower(item.Key+" "+item.Name+" "+item.Summary), search) {
			continue
		}
		filtered = append(filtered, item)
	}
	if input.Limit <= 0 {
		input.Limit = 50
	}
	pageInput := pagination.Normalize(pagination.Input{Limit: input.Limit, Offset: input.Offset}, 100)
	total := len(filtered)
	start := min(pageInput.Offset, total)
	end := min(start+pageInput.Limit, total)
	return AdminPage{
		Items: filtered[start:end],
		Page:  pagination.Page{Limit: pageInput.Limit, Offset: pageInput.Offset, Total: int64(total)},
	}, nil
}

func (s *Service) Get(ctx context.Context, actor Actor, scope Scope, key string) (AdminItem, error) {
	if err := validateActorScope(actor, scope); err != nil {
		return AdminItem{}, err
	}
	if len(key) > 160 || !packageKeyPattern.MatchString(key) {
		return AdminItem{}, fmt.Errorf("%w: invalid package key", ErrInvalidInput)
	}
	keys := []string{key}
	if _, available := s.catalog.Get(key); available {
		keys = s.catalogKeys()
	}
	rows, err := s.store.ReadKeys(ctx, actor, scope, keys)
	if err != nil {
		return AdminItem{}, err
	}
	for _, item := range s.items(scope, rows) {
		if item.Key == key {
			return item, nil
		}
	}
	return AdminItem{}, ErrPackageNotFound
}

func (s *Service) Update(ctx context.Context, actor Actor, key string, input UpdateStateInput) (AdminItem, error) {
	if err := validateActorScope(actor, input.Scope); err != nil {
		return AdminItem{}, err
	}
	if len(key) > 160 || !packageKeyPattern.MatchString(key) {
		return AdminItem{}, fmt.Errorf("%w: invalid package key", ErrInvalidInput)
	}
	if input.DesiredState != StateInherit && input.DesiredState != StateEnabled && input.DesiredState != StateDisabled {
		return AdminItem{}, fmt.Errorf("%w: invalid desired state", ErrInvalidInput)
	}
	registration, exists := s.catalog.Get(key)
	if !exists {
		return AdminItem{}, ErrPackageNotFound
	}
	if !scopeAllowed(registration.Manifest, input.Scope.ScopeType) {
		return AdminItem{}, fmt.Errorf("%w: package does not support %s scope", ErrInvalidScope, input.Scope.ScopeType)
	}
	rows, err := s.store.Change(ctx, actor, input.Scope, s.catalogKeys(), s.dependentKeys(key), key, registration.Manifest.Type, input.DesiredState, func(current, descendants []LifecycleRow) error {
		if registration.Manifest.Type == TypeModule && input.Scope.ScopeType == ScopeSite &&
			moduleNetworkEnabled(current, input.Scope, registration.Manifest) {
			return ErrNetworkActivated
		}
		exact := exactRow(current, input.Scope, key)
		currentExact := StateInherit
		if exact != nil && exact.PackageType == registration.Manifest.Type {
			currentExact = exact.Status
		}
		// A repeated request that already reached its desired state is successful,
		// even when it carries the pre-change revision.
		alreadyDesired := currentExact == input.DesiredState
		if !alreadyDesired && (input.Revision == "" || input.Revision != lifecycleRevision(input.Scope, exact)) {
			return ErrRevisionConflict
		}
		prospective := append(append([]LifecycleRow(nil), current...), descendants...)
		prospective = applyState(prospective, input.Scope, key, registration.Manifest.Type, input.DesiredState)
		if input.DesiredState == StateEnabled {
			for _, dependency := range s.catalog.DependencyClosure(key) {
				if dependency.Manifest.Key == key {
					continue
				}
				if resolveEffective(prospective, input.Scope, dependency.Manifest).state != StateEnabled {
					return fmt.Errorf("%w: %s requires active package %s", ErrDependency, key, dependency.Manifest.Key)
				}
			}
		}
		if resolveEffective(prospective, input.Scope, registration.Manifest).state == StateDisabled {
			for _, candidate := range s.catalog.All() {
				if !manifestDependsOn(candidate.Manifest, key) {
					continue
				}
				if resolveEffective(prospective, input.Scope, candidate.Manifest).state == StateEnabled {
					return fmt.Errorf("%w: active package %s requires %s", ErrDependency, candidate.Manifest.Key, key)
				}
				for _, row := range descendants {
					if row.PackageKey != candidate.Manifest.Key || row.PackageType != candidate.Manifest.Type || row.Status != StateEnabled {
						continue
					}
					rowScope := lifecycleRowScope(row)
					if resolveEffective(prospective, rowScope, candidate.Manifest).state == StateEnabled &&
						resolveEffective(prospective, rowScope, registration.Manifest).state == StateDisabled {
						return fmt.Errorf("%w: active package %s at a narrower scope requires %s", ErrDependency, candidate.Manifest.Key, key)
					}
				}
			}
		}
		return nil
	})
	if err != nil {
		return AdminItem{}, err
	}
	for _, item := range s.items(input.Scope, rows) {
		if item.Key == key {
			return item, nil
		}
	}
	return AdminItem{}, ErrPackageNotFound
}

func lifecycleRowScope(row LifecycleRow) Scope {
	if row.SiteID != "" {
		return Scope{ScopeType: ScopeSite, NetworkID: row.NetworkID, SiteID: row.SiteID}
	}
	if row.NetworkID != "" {
		return Scope{ScopeType: ScopeNetwork, NetworkID: row.NetworkID}
	}
	return Scope{ScopeType: ScopePlatform}
}

func (s *Service) Active(ctx context.Context, actor Actor, scope Scope, key string) (bool, error) {
	registration, exists := s.catalog.Get(key)
	if !exists || registration.Manifest.Type != TypeModule {
		return false, nil
	}
	if scope.ScopeType != ScopeSite || !positiveID(scope.NetworkID) || !positiveID(scope.SiteID) || actor.NetworkID != scope.NetworkID {
		return false, ErrInvalidScope
	}
	closure := s.catalog.DependencyClosure(key)
	keys := make([]string, 0, len(closure))
	for _, dependency := range closure {
		keys = append(keys, dependency.Manifest.Key)
	}
	rows, err := s.store.ReadKeys(ctx, actor, scope, keys)
	if err != nil {
		return false, err
	}
	for _, dependency := range closure {
		if resolveEffective(rows, scope, dependency.Manifest).state != StateEnabled {
			return false, nil
		}
	}
	return true, nil
}

// ActiveLanguages returns the bounded compiled language choices effective for
// a resolved Site. It is a read contract for authenticated content workflows,
// not a package-administration operation.
func (s *Service) ActiveLanguages(ctx context.Context, actor Actor, scope Scope) ([]ActiveLanguage, error) {
	if scope.ScopeType != ScopeSite || !positiveID(scope.NetworkID) || !positiveID(scope.SiteID) ||
		actor.NetworkID != scope.NetworkID {
		return nil, ErrInvalidScope
	}
	keys := make([]string, 0, len(s.catalog.ordered))
	for _, registration := range s.catalog.All() {
		if registration.Manifest.Type == TypeLanguage {
			keys = append(keys, registration.Manifest.Key)
		}
	}
	rows, err := s.store.ReadKeys(ctx, actor, scope, keys)
	if err != nil {
		return nil, err
	}
	languages := make([]ActiveLanguage, 0, len(keys))
	for _, registration := range s.catalog.All() {
		manifest := registration.Manifest
		if manifest.Type != TypeLanguage || manifest.Language == nil ||
			resolveEffective(rows, scope, manifest).state != StateEnabled {
			continue
		}
		languages = append(languages, ActiveLanguage{
			PackageKey:  manifest.Key,
			Name:        manifest.Name,
			Locale:      manifest.Language.Locale,
			PathSegment: manifest.Language.PathSegment,
		})
	}
	return languages, nil
}

func (s *Service) ActivePostLanguages(ctx context.Context, actor post.LanguageActor, scope post.LanguageScope) ([]post.LanguageOption, error) {
	languages, err := s.ActiveLanguages(ctx, Actor{
		UserID: actor.UserID, NetworkID: actor.NetworkID, PlatformAdmin: actor.PlatformAdmin, NetworkAdmin: actor.NetworkAdmin,
	}, Scope{ScopeType: ScopeSite, NetworkID: scope.NetworkID, SiteID: scope.SiteID})
	if err != nil {
		return nil, err
	}
	result := make([]post.LanguageOption, 0, len(languages))
	for _, language := range languages {
		result = append(result, post.LanguageOption{
			PackageKey: language.PackageKey, Name: language.Name, Locale: language.Locale, PathSegment: language.PathSegment,
		})
	}
	return result, nil
}

func (s *Service) catalogKeys() []string {
	registrations := s.catalog.All()
	keys := make([]string, 0, len(registrations))
	for _, registration := range registrations {
		keys = append(keys, registration.Manifest.Key)
	}
	return keys
}

func (s *Service) dependentKeys(key string) []string {
	keys := []string{}
	for _, registration := range s.catalog.All() {
		if manifestDependsOn(registration.Manifest, key) {
			keys = append(keys, registration.Manifest.Key)
		}
	}
	return keys
}

func (s *Service) items(scope Scope, rows []LifecycleRow) []AdminItem {
	keys := make(map[string]bool, len(rows)+len(s.catalog.ordered))
	for _, registration := range s.catalog.All() {
		keys[registration.Manifest.Key] = true
	}
	for _, row := range rows {
		keys[row.PackageKey] = true
	}
	items := make([]AdminItem, 0, len(keys))
	for key := range keys {
		registration, available := s.catalog.Get(key)
		manifest := registration.Manifest
		if !available {
			manifest = unavailableManifest(key, rows)
		}
		exact := exactRow(rows, scope, key)
		exactState := StateInherit
		if exact != nil {
			exactState = exact.Status
		}
		effective := effectiveResult{state: StateDisabled}
		if available {
			effective = resolveEffective(rows, scope, manifest)
		}
		item := AdminItem{
			Manifest: manifest, Available: available, SelectedScope: scope,
			ExactState: exactState, EffectiveState: effective.state,
			EffectiveSourceScope: effective.source,
			Revision:             lifecycleRevision(scope, exact), Blockers: []Blocker{},
		}
		if !available {
			item.Blockers = append(item.Blockers, Blocker{Code: "package_code_unavailable", Message: "The package lifecycle row has no matching compiled package."})
		} else if lifecycleTypeMismatch(rows, scope, manifest) {
			item.EffectiveState = StateDisabled
			item.EffectiveSourceScope = nil
			item.Blockers = append(item.Blockers, Blocker{Code: "lifecycle_type_mismatch", Message: "The lifecycle package type does not match the compiled manifest."})
		}
		if available && !scopeAllowed(manifest, scope.ScopeType) {
			item.Blockers = append(item.Blockers, Blocker{Code: "scope_not_supported", Message: "This package cannot be managed at the selected scope."})
		}
		if available && manifest.Type == TypeModule && scope.ScopeType == ScopeSite && moduleNetworkEnabled(rows, scope, manifest) {
			item.Blockers = append(item.Blockers, Blocker{Code: "network_activated", Message: "Network activation controls this module on every Site in the Network."})
		}
		if available {
			for _, dependency := range s.catalog.DependencyClosure(key) {
				if dependency.Manifest.Key == key {
					continue
				}
				if resolveEffective(rows, scope, dependency.Manifest).state != StateEnabled {
					item.Blockers = append(item.Blockers, Blocker{Code: "dependency_inactive", Message: "A required package is inactive.", PackageKey: dependency.Manifest.Key})
				}
			}
			for _, candidate := range s.catalog.All() {
				if manifestDependsOn(candidate.Manifest, key) &&
					resolveEffective(rows, scope, candidate.Manifest).state == StateEnabled {
					item.Blockers = append(item.Blockers, Blocker{Code: "active_dependent", Message: "An active package requires this package.", PackageKey: candidate.Manifest.Key})
				}
			}
		}
		items = append(items, item)
	}
	sort.Slice(items, func(i, j int) bool {
		if items[i].Type != items[j].Type {
			return items[i].Type < items[j].Type
		}
		return items[i].Key < items[j].Key
	})
	return items
}

func validateActorScope(actor Actor, scope Scope) error {
	if !actor.PlatformAdmin && !actor.NetworkAdmin && !actor.SiteAdmin {
		return ErrForbiddenScope
	}
	switch scope.ScopeType {
	case ScopePlatform:
		if scope.NetworkID != "" || scope.SiteID != "" {
			return ErrInvalidScope
		}
		if !actor.PlatformAdmin {
			return ErrForbiddenScope
		}
	case ScopeNetwork:
		if !positiveID(scope.NetworkID) || scope.SiteID != "" {
			return ErrInvalidScope
		}
		if actor.SiteAdmin || !actor.PlatformAdmin && scope.NetworkID != actor.NetworkID {
			return ErrForbiddenScope
		}
	case ScopeSite:
		if !positiveID(scope.NetworkID) || !positiveID(scope.SiteID) {
			return ErrInvalidScope
		}
		if !actor.PlatformAdmin && scope.NetworkID != actor.NetworkID {
			return ErrForbiddenScope
		}
	default:
		return ErrInvalidScope
	}
	return nil
}

func positiveID(value string) bool {
	id, err := strconv.ParseInt(value, 10, 64)
	return err == nil && id > 0
}

func scopeAllowed(manifest Manifest, scope ScopeType) bool {
	for _, allowed := range manifest.AllowedScopes {
		if allowed == scope {
			return true
		}
	}
	return false
}

func exactRow(rows []LifecycleRow, scope Scope, key string) *LifecycleRow {
	for index := range rows {
		row := &rows[index]
		if row.PackageKey == key && row.NetworkID == scope.NetworkID && row.SiteID == scope.SiteID {
			return row
		}
	}
	return nil
}

type effectiveResult struct {
	state  LifecycleState
	source *Scope
}

func resolveEffective(rows []LifecycleRow, scope Scope, manifest Manifest) effectiveResult {
	if manifest.Type == TypeModule {
		return resolveModuleEffective(rows, scope, manifest)
	}
	candidates := []Scope{scope}
	if scope.ScopeType == ScopeSite {
		candidates = append(candidates, Scope{ScopeType: ScopeNetwork, NetworkID: scope.NetworkID})
	}
	if scope.ScopeType != ScopePlatform {
		candidates = append(candidates, Scope{ScopeType: ScopePlatform})
	}
	for _, candidate := range candidates {
		if !scopeAllowed(manifest, candidate.ScopeType) {
			continue
		}
		row := exactRow(rows, candidate, manifest.Key)
		if row != nil && row.PackageType != manifest.Type {
			return effectiveResult{state: StateDisabled}
		}
		if row != nil {
			source := candidate
			return effectiveResult{state: row.Status, source: &source}
		}
	}
	return effectiveResult{state: StateDisabled}
}

func resolveModuleEffective(rows []LifecycleRow, scope Scope, manifest Manifest) effectiveResult {
	if scope.ScopeType == ScopeSite {
		networkScope := Scope{ScopeType: ScopeNetwork, NetworkID: scope.NetworkID}
		if scopeAllowed(manifest, ScopeNetwork) {
			if row := exactRow(rows, networkScope, manifest.Key); row != nil {
				if row.PackageType != manifest.Type {
					return effectiveResult{state: StateDisabled}
				}
				if row.Status == StateEnabled {
					source := networkScope
					return effectiveResult{state: StateEnabled, source: &source}
				}
			}
		}
		if scopeAllowed(manifest, ScopeSite) {
			if row := exactRow(rows, scope, manifest.Key); row != nil {
				if row.PackageType != manifest.Type {
					return effectiveResult{state: StateDisabled}
				}
				source := scope
				return effectiveResult{state: row.Status, source: &source}
			}
		}
		return effectiveResult{state: StateDisabled}
	}
	if !scopeAllowed(manifest, scope.ScopeType) {
		return effectiveResult{state: StateDisabled}
	}
	if row := exactRow(rows, scope, manifest.Key); row != nil {
		if row.PackageType != manifest.Type {
			return effectiveResult{state: StateDisabled}
		}
		source := scope
		return effectiveResult{state: row.Status, source: &source}
	}
	return effectiveResult{state: StateDisabled}
}

func moduleNetworkEnabled(rows []LifecycleRow, scope Scope, manifest Manifest) bool {
	if manifest.Type != TypeModule || scope.ScopeType != ScopeSite || !scopeAllowed(manifest, ScopeNetwork) {
		return false
	}
	row := exactRow(rows, Scope{ScopeType: ScopeNetwork, NetworkID: scope.NetworkID}, manifest.Key)
	return row != nil && row.PackageType == TypeModule && row.Status == StateEnabled
}

func lifecycleTypeMismatch(rows []LifecycleRow, scope Scope, manifest Manifest) bool {
	if manifest.Type == TypeModule && scope.ScopeType == ScopeSite {
		networkScope := Scope{ScopeType: ScopeNetwork, NetworkID: scope.NetworkID}
		if scopeAllowed(manifest, ScopeNetwork) {
			if row := exactRow(rows, networkScope, manifest.Key); row != nil {
				if row.PackageType != manifest.Type {
					return true
				}
				if row.Status == StateEnabled {
					return false
				}
			}
		}
		if scopeAllowed(manifest, ScopeSite) {
			if row := exactRow(rows, scope, manifest.Key); row != nil {
				return row.PackageType != manifest.Type
			}
		}
		return false
	}
	candidates := []Scope{scope}
	if scope.ScopeType == ScopeSite {
		candidates = append(candidates, Scope{ScopeType: ScopeNetwork, NetworkID: scope.NetworkID})
	}
	if scope.ScopeType != ScopePlatform {
		candidates = append(candidates, Scope{ScopeType: ScopePlatform})
	}
	for _, candidate := range candidates {
		if !scopeAllowed(manifest, candidate.ScopeType) {
			continue
		}
		if row := exactRow(rows, candidate, manifest.Key); row != nil {
			return row.PackageType != manifest.Type
		}
	}
	return false
}

func lifecycleRevision(scope Scope, row *LifecycleRow) string {
	state := "inherit"
	if row != nil {
		state = row.ID + "\x00" + string(row.PackageType) + "\x00" + string(row.Status) + "\x00" + row.UpdatedAt.UTC().Format("2006-01-02T15:04:05.999999999Z07:00")
	}
	payload := string(scope.ScopeType) + "\x00" + scope.NetworkID + "\x00" + scope.SiteID + "\x00" + state
	digest := sha256.Sum256([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func applyState(rows []LifecycleRow, scope Scope, key string, packageType PackageType, state LifecycleState) []LifecycleRow {
	result := make([]LifecycleRow, 0, len(rows)+1)
	for _, row := range rows {
		if row.PackageKey == key && row.NetworkID == scope.NetworkID && row.SiteID == scope.SiteID {
			continue
		}
		result = append(result, row)
	}
	if state != StateInherit {
		result = append(result, LifecycleRow{NetworkID: scope.NetworkID, SiteID: scope.SiteID, PackageKey: key, PackageType: packageType, Status: state})
	}
	return result
}

func manifestDependsOn(manifest Manifest, key string) bool {
	for _, dependency := range manifest.Dependencies {
		if dependency.Key == key {
			return true
		}
	}
	return false
}

func unavailableManifest(key string, rows []LifecycleRow) Manifest {
	packageType := PackageType("")
	for _, row := range rows {
		if row.PackageKey == key {
			packageType = row.PackageType
			break
		}
	}
	name := key
	if runes := []rune(name); len(runes) > 120 {
		name = string(runes[:120])
	}
	return Manifest{
		Key: key, Type: packageType, Name: name,
		Summary:       "Compiled implementation is unavailable.",
		AllowedScopes: []ScopeType{}, Dependencies: []Dependency{},
	}
}

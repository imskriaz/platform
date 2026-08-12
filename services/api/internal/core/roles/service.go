package roles

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
)

var (
	ErrInvalidInput     = errors.New("invalid role input")
	ErrInvalidScope     = errors.New("invalid role scope")
	ErrForbiddenScope   = errors.New("role scope is forbidden")
	ErrRoleNotFound     = errors.New("role is not available")
	ErrReservedRole     = errors.New("reserved role cannot be changed")
	ErrRevisionConflict = errors.New("role revision conflict")
)

type Store interface {
	Read(context.Context, Actor, Scope, []RoleKey) ([]OverrideRow, error)
	Replace(context.Context, Actor, Scope, RoleKey, []OverrideRow, func([]OverrideRow) (bool, error)) ([]OverrideRow, error)
}

type Service struct {
	registry *Registry
	store    Store
}

func NewService(registry *Registry, store Store) *Service {
	return &Service{registry: registry, store: store}
}

func (s *Service) List(ctx context.Context, actor Actor, scope Scope) (RolePage, error) {
	if err := validateManagementScope(actor, scope); err != nil {
		return RolePage{}, err
	}
	definitions := s.registry.VisibleRoles()
	keys := make([]RoleKey, 0, len(definitions))
	for _, definition := range definitions {
		keys = append(keys, definition.Key)
	}
	rows, err := s.store.Read(ctx, actor, scope, keys)
	if err != nil {
		return RolePage{}, err
	}
	items := make([]RoleSummary, 0, len(definitions))
	for _, definition := range definitions {
		detail := s.detail(scope, definition, rows)
		items = append(items, detail.RoleSummary)
	}
	return RolePage{Items: items}, nil
}

func (s *Service) Get(ctx context.Context, actor Actor, scope Scope, key RoleKey) (RoleDetail, error) {
	if err := validateManagementScope(actor, scope); err != nil {
		return RoleDetail{}, err
	}
	definition, exists := s.registry.Role(key)
	if !exists || definition.Hidden {
		return RoleDetail{}, ErrRoleNotFound
	}
	rows, err := s.store.Read(ctx, actor, scope, roleLineage(key))
	if err != nil {
		return RoleDetail{}, err
	}
	return s.detail(scope, definition, rows), nil
}

func (s *Service) Update(ctx context.Context, actor Actor, key RoleKey, input UpdateInput) (RoleDetail, error) {
	if err := validateManagementScope(actor, input.Scope); err != nil {
		return RoleDetail{}, err
	}
	definition, exists := s.registry.Role(key)
	if !exists || definition.Hidden {
		return RoleDetail{}, ErrRoleNotFound
	}
	if definition.Reserved {
		return RoleDetail{}, ErrReservedRole
	}
	desired, err := s.validateUpdates(input.Scope, key, input.Capabilities)
	if err != nil {
		return RoleDetail{}, err
	}
	_, err = s.store.Replace(ctx, actor, input.Scope, key, desired, func(current []OverrideRow) (bool, error) {
		currentDetail := s.detail(input.Scope, definition, current)
		if exactRowsEqual(current, desired, input.Scope, key) {
			return false, nil
		}
		if input.Revision == "" || input.Revision != currentDetail.Revision {
			return false, ErrRevisionConflict
		}
		return true, nil
	})
	if err != nil {
		return RoleDetail{}, err
	}
	rows, err := s.store.Read(ctx, actor, input.Scope, roleLineage(key))
	if err != nil {
		return RoleDetail{}, err
	}
	return s.detail(input.Scope, definition, rows), nil
}

func (s *Service) Allowed(ctx context.Context, actor Actor, scope Scope, capabilityKey string, action Action) (bool, error) {
	if actor.PlatformAdmin || actor.NetworkAdmin {
		return true, nil
	}
	if actor.UserID == "" || !validScope(scope) || !validAction(action) {
		return false, ErrInvalidInput
	}
	capability, exists := s.registry.Capability(capabilityKey)
	if !exists || !capabilitySupports(capability, scope.ScopeType) {
		return false, nil
	}
	rows, err := s.store.Read(ctx, actor, scope, roleLineage(RoleUser))
	if err != nil {
		return false, err
	}
	state := s.resolve(scope, RoleUser, capabilityKey, action, rows)
	return state.Effective, nil
}

func (s *Service) validateUpdates(scope Scope, role RoleKey, updates []CapabilityUpdate) ([]OverrideRow, error) {
	capabilities := s.registry.Capabilities(scope.ScopeType)
	if len(updates) != len(capabilities) || len(updates) > 500 {
		return nil, fmt.Errorf("%w: capability set is incomplete", ErrInvalidInput)
	}
	expected := make(map[string]bool, len(capabilities))
	for _, capability := range capabilities {
		expected[capability.Key] = true
	}
	rows := []OverrideRow{}
	seen := map[string]bool{}
	for _, update := range updates {
		if !expected[update.Key] || seen[update.Key] {
			return nil, fmt.Errorf("%w: unknown or repeated capability", ErrInvalidInput)
		}
		seen[update.Key] = true
		states := []struct {
			action Action
			state  OverrideState
		}{
			{ActionRead, update.Actions.Read}, {ActionWrite, update.Actions.Write},
			{ActionEdit, update.Actions.Edit}, {ActionDelete, update.Actions.Delete},
		}
		for _, candidate := range states {
			if candidate.state != StateInherit && candidate.state != StateAllow && candidate.state != StateDeny {
				return nil, fmt.Errorf("%w: invalid capability state", ErrInvalidInput)
			}
			if candidate.state != StateInherit {
				rows = append(rows, OverrideRow{
					Scope: scope, RoleKey: role, CapabilityKey: update.Key,
					Action: candidate.action, Effect: candidate.state == StateAllow, HasCapability: true,
				})
			}
		}
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].CapabilityKey != rows[j].CapabilityKey {
			return rows[i].CapabilityKey < rows[j].CapabilityKey
		}
		return actionOrder(rows[i].Action) < actionOrder(rows[j].Action)
	})
	return rows, nil
}

func (s *Service) detail(scope Scope, definition RoleDefinition, rows []OverrideRow) RoleDetail {
	capabilities := s.registry.Capabilities(scope.ScopeType)
	groupItems := map[string][]CapabilityItem{}
	allowed := 0
	for _, capability := range capabilities {
		item := CapabilityItem{Key: capability.Key, Name: capability.Name, Description: capability.Description}
		if definition.Reserved {
			reserved := PermissionState{
				Effective: true, ExactState: StateInherit, Source: "reserved",
				InheritedEffective: true, InheritedSource: "reserved",
			}
			item.Actions = CapabilityActions{Read: reserved, Write: reserved, Edit: reserved, Delete: reserved}
			allowed += len(Actions)
		} else {
			item.Actions = CapabilityActions{
				Read:   s.resolve(scope, definition.Key, capability.Key, ActionRead, rows),
				Write:  s.resolve(scope, definition.Key, capability.Key, ActionWrite, rows),
				Edit:   s.resolve(scope, definition.Key, capability.Key, ActionEdit, rows),
				Delete: s.resolve(scope, definition.Key, capability.Key, ActionDelete, rows),
			}
			for _, state := range []PermissionState{item.Actions.Read, item.Actions.Write, item.Actions.Edit, item.Actions.Delete} {
				if state.Effective {
					allowed++
				}
			}
		}
		groupItems[capability.GroupKey] = append(groupItems[capability.GroupKey], item)
	}
	groups := []CapabilityGroup{}
	for _, group := range s.registry.Groups() {
		items := groupItems[group.Key]
		if len(items) == 0 {
			continue
		}
		groups = append(groups, CapabilityGroup{Key: group.Key, Name: group.Name, Description: group.Description, Capabilities: items})
	}
	source := "inherited"
	if definition.Reserved {
		source = "reserved"
	} else if hasExactOverride(rows, scope, definition.Key) {
		source = string(scope.ScopeType)
	}
	detail := RoleDetail{
		RoleSummary: RoleSummary{
			Key: definition.Key, Name: definition.Name, Description: definition.Description,
			Reserved: definition.Reserved, Editable: !definition.Reserved,
			CapabilityCount: len(capabilities), AllowedActionCount: allowed, Source: source,
		},
		SelectedScope: scope.ScopeType, Groups: groups,
	}
	detail.Revision = roleRevision(detail)
	return detail
}

func (s *Service) resolve(scope Scope, role RoleKey, capability string, action Action, rows []OverrideRow) PermissionState {
	lineage := roleLineage(role)
	if len(lineage) == 0 {
		return PermissionState{ExactState: StateInherit}
	}
	state := s.resolveDirect(scope, lineage[0], capability, action, rows)
	for _, inheritedRole := range lineage[1:] {
		inherited := s.resolveDirect(scope, inheritedRole, capability, action, rows)
		if inherited.Effective && !state.Effective {
			state.Effective = true
			state.Source = inherited.Source
		}
		if inherited.InheritedEffective && !state.InheritedEffective {
			state.InheritedEffective = true
			state.InheritedSource = inherited.InheritedSource
		}
	}
	return state
}

func (s *Service) resolveDirect(scope Scope, role RoleKey, capability string, action Action, rows []OverrideRow) PermissionState {
	state := PermissionState{
		Effective: s.registry.Default(role, capability, action), ExactState: StateInherit, Source: "core",
		InheritedEffective: s.registry.Default(role, capability, action), InheritedSource: "core",
	}
	for _, candidate := range resolutionScopes(scope) {
		if candidate == scope {
			state.InheritedEffective = state.Effective
			state.InheritedSource = state.Source
		}
		for _, row := range rows {
			if !row.HasCapability || row.RoleKey != role || row.Scope != candidate || row.CapabilityKey != capability || row.Action != action {
				continue
			}
			state.Effective = row.Effect
			state.Source = string(candidate.ScopeType)
			if candidate == scope {
				if row.Effect {
					state.ExactState = StateAllow
				} else {
					state.ExactState = StateDeny
				}
			}
		}
	}
	return state
}

func roleRevision(detail RoleDetail) string {
	parts := []string{string(detail.Key), string(detail.SelectedScope)}
	for _, group := range detail.Groups {
		for _, capability := range group.Capabilities {
			parts = append(parts, capability.Key)
			for _, state := range []PermissionState{capability.Actions.Read, capability.Actions.Write, capability.Actions.Edit, capability.Actions.Delete} {
				parts = append(parts,
					strconv.FormatBool(state.Effective), string(state.ExactState), state.Source,
					strconv.FormatBool(state.InheritedEffective), state.InheritedSource,
				)
			}
		}
	}
	digest := sha256.Sum256([]byte(strings.Join(parts, "\x00")))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func resolutionScopes(scope Scope) []Scope {
	scopes := []Scope{{ScopeType: ScopePlatform}}
	if scope.ScopeType == ScopeNetwork || scope.ScopeType == ScopeSite {
		scopes = append(scopes, Scope{ScopeType: ScopeNetwork, NetworkID: scope.NetworkID})
	}
	if scope.ScopeType == ScopeSite {
		scopes = append(scopes, scope)
	}
	return scopes
}

func hasExactOverride(rows []OverrideRow, scope Scope, role RoleKey) bool {
	for _, row := range rows {
		if row.HasCapability && row.Scope == scope && row.RoleKey == role {
			return true
		}
	}
	return false
}

func exactRowsEqual(current, desired []OverrideRow, scope Scope, role RoleKey) bool {
	currentValues := map[string]bool{}
	for _, row := range current {
		if row.HasCapability && row.Scope == scope && row.RoleKey == role {
			currentValues[row.CapabilityKey+"\x00"+string(row.Action)] = row.Effect
		}
	}
	if len(currentValues) != len(desired) {
		return false
	}
	for _, row := range desired {
		value, exists := currentValues[row.CapabilityKey+"\x00"+string(row.Action)]
		if !exists || value != row.Effect {
			return false
		}
	}
	return true
}

func validateManagementScope(actor Actor, scope Scope) error {
	if !actor.PlatformAdmin && !actor.NetworkAdmin {
		return ErrForbiddenScope
	}
	if !validScope(scope) {
		return ErrInvalidScope
	}
	if scope.ScopeType == ScopePlatform && !actor.PlatformAdmin {
		return ErrForbiddenScope
	}
	if scope.ScopeType != ScopePlatform && !actor.PlatformAdmin && actor.NetworkID != scope.NetworkID {
		return ErrForbiddenScope
	}
	return nil
}

func validScope(scope Scope) bool {
	switch scope.ScopeType {
	case ScopePlatform:
		return scope.NetworkID == "" && scope.SiteID == ""
	case ScopeNetwork:
		return positiveID(scope.NetworkID) && scope.SiteID == ""
	case ScopeSite:
		return positiveID(scope.NetworkID) && positiveID(scope.SiteID)
	default:
		return false
	}
}

func positiveID(value string) bool {
	id, err := strconv.ParseInt(value, 10, 64)
	return err == nil && id > 0
}

func actionOrder(action Action) int {
	for index, candidate := range Actions {
		if candidate == action {
			return index
		}
	}
	return len(Actions)
}

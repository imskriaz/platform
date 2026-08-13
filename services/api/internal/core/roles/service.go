package roles

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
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
	ErrRoleInUse        = errors.New("role is in use")
	ErrRoleDependency   = errors.New("role has dependent roles")
	ErrDefaultRole      = errors.New("default role cannot be deleted")
	ErrRoleConflict     = errors.New("role already exists")
)

type Store interface {
	Read(context.Context, Actor, Scope, []RoleKey) ([]OverrideRow, error)
	Replace(context.Context, Actor, DefinitionRow, []OverrideRow, func([]OverrideRow) (bool, error)) ([]OverrideRow, error)
	ReadDefinitions(context.Context, Actor, Scope) ([]DefinitionRow, error)
	CreateDefinition(context.Context, Actor, DefinitionRow) error
	DeleteDefinitions(context.Context, Actor, Scope, []RoleKey) error
	AssignedRole(context.Context, Actor, Scope) (RoleKey, error)
	Assign(context.Context, Actor, Scope, RoleKey, []string) error
}

type Service struct {
	registry *Registry
	store    Store
}

func NewService(registry *Registry, store Store) *Service {
	return &Service{registry: registry, store: store}
}

func (s *Service) List(ctx context.Context, actor Actor, scope Scope) (RolePage, error) {
	actor, err := s.managementActor(ctx, actor, scope)
	if err != nil {
		return RolePage{}, err
	}
	definitions, err := s.visibleDefinitions(ctx, actor, scope)
	if err != nil {
		return RolePage{}, err
	}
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
	actor, err := s.managementActor(ctx, actor, scope)
	if err != nil {
		return RoleDetail{}, err
	}
	definitions, err := s.visibleDefinitions(ctx, actor, scope)
	if err != nil {
		return RoleDetail{}, err
	}
	definition, exists := findDefinition(definitions, key)
	if !exists || definition.Hidden {
		return RoleDetail{}, ErrRoleNotFound
	}
	rows, err := s.store.Read(ctx, actor, scope, definitionLineage(definition))
	if err != nil {
		return RoleDetail{}, err
	}
	return s.detail(scope, definition, rows), nil
}

func (s *Service) Update(ctx context.Context, actor Actor, key RoleKey, input UpdateInput) (RoleDetail, error) {
	actor, err := s.managementActor(ctx, actor, input.Scope)
	if err != nil {
		return RoleDetail{}, err
	}
	definitions, err := s.visibleDefinitions(ctx, actor, input.Scope)
	if err != nil {
		return RoleDetail{}, err
	}
	definition, exists := findDefinition(definitions, key)
	if !exists || definition.Hidden {
		return RoleDetail{}, ErrRoleNotFound
	}
	if definition.Reserved {
		return RoleDetail{}, ErrReservedRole
	}
	if input.Name == "" {
		input.Name, input.Description, input.BaseRoleKey, input.Default = definition.Name, definition.Description, definition.BaseRoleKey, definition.Default
	}
	if err := validateRoleText(input.Name, input.Description); err != nil {
		return RoleDetail{}, err
	}
	if input.BaseRoleKey != RoleUser && input.BaseRoleKey != RoleGuest && input.BaseRoleKey != "" {
		return RoleDetail{}, ErrInvalidInput
	}
	if key == RoleGuest {
		input.BaseRoleKey = ""
	}
	if key == RoleUser && input.BaseRoleKey == "" {
		input.BaseRoleKey = RoleGuest
	}
	desired, err := s.validateUpdates(input.Scope, key, input.Capabilities)
	if err != nil {
		return RoleDetail{}, err
	}
	current, err := s.Get(ctx, actor, input.Scope, key)
	if err != nil {
		return RoleDetail{}, err
	}
	metadataChanged := input.Name != current.Name || input.Description != current.Description || input.Default != current.Default || rolePointerValue(current.BaseRoleKey) != input.BaseRoleKey
	if current.Default && !input.Default {
		return RoleDetail{}, ErrDefaultRole
	}
	if metadataChanged && input.Revision != current.Revision {
		return RoleDetail{}, ErrRevisionConflict
	}
	_, err = s.store.Replace(ctx, actor, DefinitionRow{Scope: input.Scope, RoleKey: key, State: "defined", Name: input.Name, Description: input.Description, BaseRoleKey: input.BaseRoleKey, Default: input.Default, ExpectedName: current.Name, ExpectedDescription: current.Description, ExpectedBaseRoleKey: rolePointerValue(current.BaseRoleKey), ExpectedDefault: current.Default}, desired, func(current []OverrideRow) (bool, error) {
		currentDetail := s.detail(input.Scope, definition, current)
		if exactRowsEqual(current, desired, input.Scope, key) && !metadataChanged {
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
	return s.Get(ctx, actor, input.Scope, key)
}

func rolePointerValue(value *RoleKey) RoleKey {
	if value == nil {
		return ""
	}
	return *value
}

func (s *Service) Create(ctx context.Context, actor Actor, input CreateInput) (RoleDetail, error) {
	actor, err := s.managementActor(ctx, actor, input.Scope)
	if err != nil {
		return RoleDetail{}, err
	}
	if !customRolePattern.MatchString(string(input.Key)) || input.BaseRoleKey != RoleUser && input.BaseRoleKey != RoleGuest {
		return RoleDetail{}, ErrInvalidInput
	}
	if err := validateRoleText(input.Name, input.Description); err != nil {
		return RoleDetail{}, err
	}
	if err := s.store.CreateDefinition(ctx, actor, DefinitionRow{Scope: input.Scope, RoleKey: input.Key, State: "defined", Name: input.Name, Description: input.Description, BaseRoleKey: input.BaseRoleKey, Default: input.Default}); err != nil {
		return RoleDetail{}, err
	}
	return s.Get(ctx, actor, input.Scope, input.Key)
}

func (s *Service) Delete(ctx context.Context, actor Actor, input BulkDeleteInput) (BulkDeleteResult, error) {
	actor, err := s.managementActor(ctx, actor, input.Scope)
	if err != nil {
		return BulkDeleteResult{}, err
	}
	if len(input.RoleKeys) == 0 || len(input.RoleKeys) > 100 {
		return BulkDeleteResult{}, ErrInvalidInput
	}
	seen := map[RoleKey]bool{}
	definitions, err := s.visibleDefinitions(ctx, actor, input.Scope)
	if err != nil {
		return BulkDeleteResult{}, err
	}
	for _, key := range input.RoleKeys {
		if seen[key] || key == RoleAdmin || key == RolePlatformAdmin || key == RoleNetworkAdmin {
			return BulkDeleteResult{}, ErrInvalidInput
		}
		seen[key] = true
		definition, exists := findDefinition(definitions, key)
		if !exists {
			return BulkDeleteResult{}, ErrRoleNotFound
		}
		if definition.Default {
			return BulkDeleteResult{}, ErrDefaultRole
		}
	}
	keys := make([]RoleKey, 0, len(seen))
	for key := range seen {
		keys = append(keys, key)
	}
	sort.Slice(keys, func(i, j int) bool { return keys[i] < keys[j] })
	if err := s.store.DeleteDefinitions(ctx, actor, input.Scope, keys); err != nil {
		return BulkDeleteResult{}, err
	}
	return BulkDeleteResult{DeletedRoleKeys: keys}, nil
}

var customRolePattern = regexp.MustCompile(`^custom\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`)

func validateRoleText(name, description string) error {
	if name == "" || name != strings.TrimSpace(name) || len([]rune(name)) > 120 || description != strings.TrimSpace(description) || len([]rune(description)) > 500 {
		return ErrInvalidInput
	}
	return nil
}

func (s *Service) visibleDefinitions(ctx context.Context, actor Actor, scope Scope) ([]RoleDefinition, error) {
	rows, err := s.store.ReadDefinitions(ctx, actor, scope)
	if err != nil {
		return nil, err
	}
	definitions := []RoleDefinition{{Key: RoleAdmin, Name: "Administrator", Description: "Full administration authority for the current surface.", Reserved: true}}
	for _, row := range effectiveDefinitions(rows) {
		if row.RoleKey == RoleAdmin {
			definitions[0].AssignmentCount = row.AssignmentCount
			continue
		}
		lineage := []RoleKey{row.RoleKey}
		if row.BaseRoleKey != "" {
			lineage = append(lineage, roleLineage(row.BaseRoleKey)...)
		}
		definitions = append(definitions, RoleDefinition{Key: row.RoleKey, Name: row.Name, Description: row.Description, Custom: strings.HasPrefix(string(row.RoleKey), "custom."), Default: row.Default, BaseRoleKey: row.BaseRoleKey, AssignmentCount: row.AssignmentCount, Lineage: lineage})
	}
	sort.SliceStable(definitions[1:], func(i, j int) bool { return definitions[i+1].Name < definitions[j+1].Name })
	return definitions, nil
}

func effectiveDefinitions(rows []DefinitionRow) []DefinitionRow {
	values := map[RoleKey]DefinitionRow{}
	for _, row := range rows {
		if row.State == "deleted" {
			delete(values, row.RoleKey)
		} else if row.State == "defined" {
			values[row.RoleKey] = row
		}
	}
	result := make([]DefinitionRow, 0, len(values))
	for _, row := range values {
		result = append(result, row)
	}
	return result
}

func findDefinition(definitions []RoleDefinition, key RoleKey) (RoleDefinition, bool) {
	for _, value := range definitions {
		if value.Key == key {
			return value, true
		}
	}
	return RoleDefinition{}, false
}
func definitionLineage(def RoleDefinition) []RoleKey {
	if len(def.Lineage) > 0 {
		return append([]RoleKey(nil), def.Lineage...)
	}
	if strings.HasPrefix(string(def.Key), "custom.") {
		return []RoleKey{def.Key, RoleUser, RoleGuest}
	}
	return roleLineage(def.Key)
}

func (s *Service) Allowed(ctx context.Context, actor Actor, scope Scope, capabilityKey string, action Action) (bool, error) {
	if actor.UserID == "" || !validScope(scope) || !validAction(action) {
		return false, ErrInvalidInput
	}
	capability, exists := s.registry.Capability(capabilityKey)
	if !exists || !capabilitySupports(capability, scope.ScopeType) || !capabilitySupportsAction(capability, action) {
		return false, nil
	}
	if actor.PlatformAdmin {
		return true, nil
	}
	if actor.NetworkAdmin {
		if actor.NetworkID == "" || actor.NetworkID != scope.NetworkID || scope.ScopeType == ScopePlatform {
			return false, ErrForbiddenScope
		}
		return true, nil
	}
	role := actor.RoleKey
	var err error
	if role == "" {
		role, err = s.store.AssignedRole(ctx, actor, scope)
		if err != nil {
			return false, err
		}
	}
	if role == "" {
		definitions, err := s.visibleDefinitions(ctx, actor, scope)
		if err != nil {
			return false, err
		}
		for _, candidate := range definitions {
			if candidate.Default && !candidate.Reserved {
				role = candidate.Key
				break
			}
		}
		if role == "" {
			return false, nil
		}
	}
	definitions, err := s.visibleDefinitions(ctx, actor, scope)
	if err != nil {
		return false, err
	}
	definition, exists := findDefinition(definitions, role)
	if !exists {
		return false, nil
	}
	if definition.Reserved {
		if role == RoleAdmin && scope.ScopeType == ScopeSite {
			return true, nil
		}
		return false, nil
	}
	rows, err := s.store.Read(ctx, actor, scope, definitionLineage(definition))
	if err != nil {
		return false, err
	}
	state := s.resolveWithLineage(scope, definitionLineage(definition), capabilityKey, action, rows)
	return state.Effective, nil
}

func (s *Service) BulkAssign(ctx context.Context, actor Actor, input BulkAssignInput) (BulkAssignResult, error) {
	actor, err := s.managementActor(ctx, actor, input.Scope)
	if err != nil {
		return BulkAssignResult{}, err
	}
	if input.Scope.ScopeType != ScopeNetwork && input.Scope.ScopeType != ScopeSite || input.RoleKey == RoleGuest || len(input.UserIDs) == 0 || len(input.UserIDs) > 100 {
		return BulkAssignResult{}, ErrInvalidInput
	}
	definitions, err := s.visibleDefinitions(ctx, actor, input.Scope)
	if err != nil {
		return BulkAssignResult{}, err
	}
	definition, exists := findDefinition(definitions, input.RoleKey)
	if !exists || definition.Reserved && !(input.RoleKey == RoleAdmin && input.Scope.ScopeType == ScopeSite) {
		return BulkAssignResult{}, ErrRoleNotFound
	}
	seen := map[string]bool{}
	ids := make([]string, 0, len(input.UserIDs))
	for _, id := range input.UserIDs {
		if !positiveID(id) || seen[id] {
			return BulkAssignResult{}, ErrInvalidInput
		}
		seen[id] = true
		ids = append(ids, id)
	}
	sort.Strings(ids)
	if err := s.store.Assign(ctx, actor, input.Scope, input.RoleKey, ids); err != nil {
		return BulkAssignResult{}, err
	}
	return BulkAssignResult{UpdatedUserIDs: ids, RoleKey: input.RoleKey}, nil
}

func (s *Service) DefaultRole(ctx context.Context, actor Actor, scope Scope) (RoleOption, error) {
	if !validScope(scope) {
		return RoleOption{}, ErrInvalidScope
	}
	definitions, err := s.visibleDefinitions(ctx, actor, scope)
	if err != nil {
		return RoleOption{}, err
	}
	var result RoleOption
	for _, definition := range definitions {
		if definition.Default && !definition.Reserved {
			if result.Key != "" {
				return RoleOption{}, ErrDefaultRole
			}
			result = RoleOption{Key: definition.Key, Name: definition.Name}
		}
	}
	if result.Key != "" {
		return result, nil
	}
	return RoleOption{}, ErrRoleNotFound
}

func (s *Service) IsSiteAdministrator(ctx context.Context, actor Actor, scope Scope) (bool, error) {
	if actor.UserID == "" || scope.ScopeType != ScopeSite || !validScope(scope) {
		return false, ErrInvalidScope
	}
	if actor.PlatformAdmin {
		return true, nil
	}
	if actor.NetworkAdmin {
		if actor.NetworkID != scope.NetworkID {
			return false, ErrForbiddenScope
		}
		return true, nil
	}
	role, err := s.store.AssignedRole(ctx, actor, scope)
	if err != nil {
		return false, err
	}
	return role == RoleAdmin, nil
}

func (s *Service) validateUpdates(scope Scope, role RoleKey, updates []CapabilityUpdate) ([]OverrideRow, error) {
	capabilities := s.registry.Capabilities(scope.ScopeType)
	if len(updates) != len(capabilities) || len(updates) > 500 {
		return nil, fmt.Errorf("%w: capability set is incomplete", ErrInvalidInput)
	}
	expected := make(map[string]CapabilityDefinition, len(capabilities))
	for _, capability := range capabilities {
		expected[capability.Key] = capability
	}
	rows := []OverrideRow{}
	totalActions := 0
	seen := map[string]bool{}
	for _, update := range updates {
		capability, exists := expected[update.Key]
		if !exists || seen[update.Key] {
			return nil, fmt.Errorf("%w: unknown or repeated capability", ErrInvalidInput)
		}
		seen[update.Key] = true
		if len(update.Actions) != len(capability.Actions) {
			return nil, fmt.Errorf("%w: action set is incomplete", ErrInvalidInput)
		}
		totalActions += len(update.Actions)
		if totalActions > 2000 {
			return nil, fmt.Errorf("%w: action set exceeds limit", ErrInvalidInput)
		}
		actionKeys := map[Action]bool{}
		for _, action := range capability.Actions {
			actionKeys[action.Key] = true
		}
		seenActions := map[Action]bool{}
		for _, candidate := range update.Actions {
			if !actionKeys[candidate.Key] || seenActions[candidate.Key] || candidate.State != StateInherit && candidate.State != StateAllow && candidate.State != StateDeny {
				return nil, fmt.Errorf("%w: invalid capability state", ErrInvalidInput)
			}
			seenActions[candidate.Key] = true
			if candidate.State != StateInherit {
				rows = append(rows, OverrideRow{
					Scope: scope, RoleKey: role, CapabilityKey: update.Key,
					Action: candidate.Key, Effect: candidate.State == StateAllow, HasCapability: true,
				})
			}
		}
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].CapabilityKey != rows[j].CapabilityKey {
			return rows[i].CapabilityKey < rows[j].CapabilityKey
		}
		return rows[i].Action < rows[j].Action
	})
	return rows, nil
}

func (s *Service) detail(scope Scope, definition RoleDefinition, rows []OverrideRow) RoleDetail {
	capabilities := s.registry.Capabilities(scope.ScopeType)
	groupItems := map[string][]CapabilityItem{}
	allowed := 0
	for _, capability := range capabilities {
		item := CapabilityItem{Key: capability.Key, Name: capability.Name, Description: capability.Description}
		lineage := definitionLineage(definition)
		for _, action := range capability.Actions {
			var state PermissionState
			if definition.Reserved {
				reserved := PermissionState{
					Effective: true, ExactState: StateInherit, Source: "reserved",
					InheritedEffective: true, InheritedSource: "reserved",
				}
				state = reserved
			} else {
				state = s.resolveWithLineage(scope, lineage, capability.Key, action.Key, rows)
			}
			item.Actions = append(item.Actions, CapabilityAction{Key: action.Key, Name: action.Name, Description: action.Description, State: state})
			if state.Effective {
				allowed++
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
			Custom: definition.Custom, Deletable: !definition.Reserved && !definition.Default && definition.AssignmentCount == 0,
			Default: definition.Default, AssignmentCount: definition.AssignmentCount,
		},
		SelectedScope: scope.ScopeType, Groups: groups,
	}
	detail.Revision = roleRevision(detail)
	if definition.BaseRoleKey != "" {
		base := definition.BaseRoleKey
		detail.BaseRoleKey = &base
	}
	return detail
}

func (s *Service) resolve(scope Scope, role RoleKey, capability string, action Action, rows []OverrideRow) PermissionState {
	lineage := roleLineage(role)
	if len(lineage) == 0 && strings.HasPrefix(string(role), "custom.") {
		lineage = []RoleKey{role, RoleUser, RoleGuest}
	}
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

func (s *Service) resolveWithLineage(scope Scope, lineage []RoleKey, capability string, action Action, rows []OverrideRow) PermissionState {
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
	base := ""
	if detail.BaseRoleKey != nil {
		base = string(*detail.BaseRoleKey)
	}
	parts := []string{string(detail.Key), string(detail.SelectedScope), detail.Name, detail.Description, base, strconv.FormatBool(detail.Default)}
	for _, group := range detail.Groups {
		for _, capability := range group.Capabilities {
			parts = append(parts, capability.Key)
			for _, action := range capability.Actions {
				state := action.State
				parts = append(parts, string(action.Key))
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

func (s *Service) managementActor(ctx context.Context, actor Actor, scope Scope) (Actor, error) {
	if !validScope(scope) {
		return Actor{}, ErrInvalidScope
	}
	if actor.UserID == "" {
		return Actor{}, ErrForbiddenScope
	}
	if actor.PlatformAdmin {
		return actor, nil
	}
	if scope.ScopeType == ScopePlatform || actor.NetworkID == "" || actor.NetworkID != scope.NetworkID {
		return Actor{}, ErrForbiddenScope
	}
	if actor.NetworkAdmin {
		return actor, nil
	}
	if scope.ScopeType != ScopeSite {
		return Actor{}, ErrForbiddenScope
	}
	allowed, err := s.IsSiteAdministrator(ctx, actor, scope)
	if err != nil {
		return Actor{}, err
	}
	if !allowed {
		return Actor{}, ErrForbiddenScope
	}
	actor.SiteAdmin = true
	return actor, nil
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

package roles

import (
	"fmt"
	"regexp"
	"sort"
	"strings"
)

var registryKeyPattern = regexp.MustCompile(`^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*)*$`)

type Registry struct {
	roles         map[RoleKey]RoleDefinition
	groups        map[string]GroupDefinition
	capabilities  map[string]CapabilityDefinition
	orderedRoles  []RoleDefinition
	orderedGroups []GroupDefinition
}

func NewRegistry(contributions ...Contribution) (*Registry, error) {
	registry := &Registry{
		roles: map[RoleKey]RoleDefinition{}, groups: map[string]GroupDefinition{},
		capabilities: map[string]CapabilityDefinition{},
	}
	for _, role := range coreRoleDefinitions() {
		registry.roles[role.Key] = role
		registry.orderedRoles = append(registry.orderedRoles, role)
	}
	all := append([]Contribution{CoreContribution()}, contributions...)
	if len(all) > 1001 {
		return nil, fmt.Errorf("role capability registry exceeds 1000 contributions")
	}
	for _, contribution := range all {
		if err := registry.add(contribution); err != nil {
			return nil, err
		}
	}
	for _, capability := range registry.capabilities {
		if _, exists := registry.groups[capability.GroupKey]; !exists {
			return nil, fmt.Errorf("capability %q references unavailable group %q", capability.Key, capability.GroupKey)
		}
	}
	sort.Slice(registry.orderedGroups, func(i, j int) bool {
		if registry.orderedGroups[i].Order != registry.orderedGroups[j].Order {
			return registry.orderedGroups[i].Order < registry.orderedGroups[j].Order
		}
		return registry.orderedGroups[i].Key < registry.orderedGroups[j].Key
	})
	return registry, nil
}

func (r *Registry) add(contribution Contribution) error {
	owner := strings.TrimSpace(contribution.Owner)
	if owner == "" || len(owner) > 160 || !registryKeyPattern.MatchString(owner) {
		return fmt.Errorf("role capability contribution has invalid owner %q", contribution.Owner)
	}
	if len(contribution.Groups) > 100 || len(contribution.Capabilities) > 500 {
		return fmt.Errorf("role capability contribution %q exceeds its bounded size", owner)
	}
	namespace := owner + "."
	for _, group := range contribution.Groups {
		if err := validateDefinition(group.Key, group.Name, group.Description); err != nil {
			return fmt.Errorf("capability group from %q: %w", owner, err)
		}
		if !strings.HasPrefix(group.Key, namespace) {
			return fmt.Errorf("capability group %q must use owner namespace %q", group.Key, namespace)
		}
		if _, exists := r.groups[group.Key]; exists {
			return fmt.Errorf("duplicate capability group %q", group.Key)
		}
		r.groups[group.Key] = group
		r.orderedGroups = append(r.orderedGroups, group)
	}
	for _, capability := range contribution.Capabilities {
		if err := validateDefinition(capability.Key, capability.Name, capability.Description); err != nil {
			return fmt.Errorf("capability from %q: %w", owner, err)
		}
		if !strings.HasPrefix(capability.Key, namespace) || !strings.HasPrefix(capability.GroupKey, namespace) ||
			!registryKeyPattern.MatchString(capability.GroupKey) {
			return fmt.Errorf("capability %q requires a grouped namespaced key", capability.Key)
		}
		if _, exists := r.capabilities[capability.Key]; exists {
			return fmt.Errorf("duplicate capability %q", capability.Key)
		}
		if err := validateCapability(capability); err != nil {
			return err
		}
		r.capabilities[capability.Key] = capability
	}
	return nil
}

func validateDefinition(key, name, description string) error {
	if len(key) > 160 || !registryKeyPattern.MatchString(key) {
		return fmt.Errorf("invalid key %q", key)
	}
	if name == "" || name != strings.TrimSpace(name) || len([]rune(name)) > 120 ||
		description != strings.TrimSpace(description) || len([]rune(description)) > 500 {
		return fmt.Errorf("definition %q has invalid display text", key)
	}
	return nil
}

func validateCapability(capability CapabilityDefinition) error {
	if len(capability.Scopes) == 0 || len(capability.Scopes) > 3 {
		return fmt.Errorf("capability %q requires one to three scopes", capability.Key)
	}
	seenScopes := map[ScopeType]bool{}
	for _, scope := range capability.Scopes {
		if scope != ScopePlatform && scope != ScopeNetwork && scope != ScopeSite || seenScopes[scope] {
			return fmt.Errorf("capability %q has invalid or repeated scope %q", capability.Key, scope)
		}
		seenScopes[scope] = true
	}
	for role, actions := range capability.Defaults {
		if role != RoleUser && role != RoleGuest {
			return fmt.Errorf("capability %q defines defaults for reserved role %q", capability.Key, role)
		}
		seenActions := map[Action]bool{}
		for _, action := range actions {
			if !validAction(action) || seenActions[action] {
				return fmt.Errorf("capability %q has invalid or repeated action %q", capability.Key, action)
			}
			seenActions[action] = true
		}
	}
	return nil
}

func (r *Registry) VisibleRoles() []RoleDefinition {
	roles := make([]RoleDefinition, 0, len(r.orderedRoles))
	for _, role := range r.orderedRoles {
		if !role.Hidden {
			roles = append(roles, role)
		}
	}
	return roles
}

func (r *Registry) Role(key RoleKey) (RoleDefinition, bool) {
	role, exists := r.roles[key]
	return role, exists
}

func (r *Registry) Groups() []GroupDefinition {
	return append([]GroupDefinition(nil), r.orderedGroups...)
}

func (r *Registry) Capabilities(scope ScopeType) []CapabilityDefinition {
	capabilities := make([]CapabilityDefinition, 0, len(r.capabilities))
	for _, capability := range r.capabilities {
		if capabilitySupports(capability, scope) {
			capabilities = append(capabilities, capability)
		}
	}
	sort.Slice(capabilities, func(i, j int) bool { return capabilities[i].Key < capabilities[j].Key })
	return capabilities
}

func (r *Registry) Capability(key string) (CapabilityDefinition, bool) {
	capability, exists := r.capabilities[key]
	return capability, exists
}

func (r *Registry) Default(role RoleKey, capability string, action Action) bool {
	definition, exists := r.capabilities[capability]
	if !exists {
		return false
	}
	for _, allowed := range definition.Defaults[role] {
		if allowed == action {
			return true
		}
	}
	return false
}

func roleLineage(role RoleKey) []RoleKey {
	hierarchy := []RoleKey{RolePlatformAdmin, RoleNetworkAdmin, RoleAdmin, RoleUser, RoleGuest}
	for index, candidate := range hierarchy {
		if candidate == role {
			return append([]RoleKey(nil), hierarchy[index:]...)
		}
	}
	return nil
}

func coreRoleDefinitions() []RoleDefinition {
	return []RoleDefinition{
		{Key: RolePlatformAdmin, Name: "Platform Admin", Description: "Reserved Platform administration authority.", Reserved: true, Hidden: true},
		{Key: RoleNetworkAdmin, Name: "Network Admin", Description: "Reserved Network administration authority.", Reserved: true, Hidden: true},
		{Key: RoleAdmin, Name: "Administrator", Description: "Full administration authority for the current surface.", Reserved: true},
		{Key: RoleUser, Name: "User", Description: "Standard signed-in access.", Reserved: false},
		{Key: RoleGuest, Name: "Guest", Description: "Default policy for temporary Site access; guest sessions are not enabled yet.", Reserved: false},
	}
}

func CoreContribution() Contribution {
	return Contribution{
		Owner: "core",
		Groups: []GroupDefinition{
			{Key: "core.content", Name: "Content", Description: "Publishing and media capabilities.", Order: 100},
			{Key: "core.people", Name: "People", Description: "Directory and personal information capabilities.", Order: 200},
			{Key: "core.system", Name: "Administration", Description: "Configuration and administration capabilities.", Order: 300},
		},
		Capabilities: []CapabilityDefinition{
			capability("core.posts", "core.content", "Posts", "Create and manage posts.", []ScopeType{ScopeSite}, map[RoleKey][]Action{RoleUser: {ActionRead}}),
			capability("core.pages", "core.content", "Pages", "Create and manage pages.", []ScopeType{ScopeSite}, map[RoleKey][]Action{RoleUser: {ActionRead}}),
			capability("core.assets", "core.content", "Media and files", "Upload and manage Site images and files.", []ScopeType{ScopeSite}, nil),
			capability("core.directory", "core.people", "Member directory", "View and manage the member directory.", []ScopeType{ScopeNetwork, ScopeSite}, map[RoleKey][]Action{RoleUser: {ActionRead}}),
			capability("core.profile", "core.people", "Profiles", "View and maintain personal profiles.", []ScopeType{ScopeSite}, map[RoleKey][]Action{RoleUser: {ActionRead, ActionEdit}}),
			capability("core.modules", "core.system", "Modules", "Manage built-in capabilities.", []ScopeType{ScopePlatform, ScopeNetwork, ScopeSite}, nil),
			capability("core.settings", "core.system", "Settings", "Manage configuration for the current scope.", []ScopeType{ScopePlatform, ScopeNetwork, ScopeSite}, nil),
			capability("core.roles", "core.system", "Roles", "Manage role capability policy.", []ScopeType{ScopePlatform, ScopeNetwork, ScopeSite}, nil),
			capability("core.sites", "core.system", "Sites", "Manage Sites in the current Network.", []ScopeType{ScopeNetwork}, nil),
			capability("core.networks", "core.system", "Networks", "Manage Networks across the Platform.", []ScopeType{ScopePlatform}, nil),
			capability("core.packages", "core.system", "Packages", "Manage the compiled package registry.", []ScopeType{ScopePlatform}, nil),
			capability("core.database", "core.system", "Database", "Inspect and manage Platform data.", []ScopeType{ScopePlatform}, nil),
		},
	}
}

func capability(key, groupKey, name, description string, scopes []ScopeType, defaults map[RoleKey][]Action) CapabilityDefinition {
	if defaults == nil {
		defaults = map[RoleKey][]Action{}
	}
	return CapabilityDefinition{Key: key, GroupKey: groupKey, Name: name, Description: description, Scopes: scopes, Defaults: defaults}
}

func capabilitySupports(capability CapabilityDefinition, scope ScopeType) bool {
	for _, candidate := range capability.Scopes {
		if candidate == scope {
			return true
		}
	}
	return false
}

func validAction(action Action) bool {
	return action == ActionRead || action == ActionWrite || action == ActionEdit || action == ActionDelete
}

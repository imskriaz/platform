package roles

import "time"

type ScopeType string

const (
	ScopePlatform ScopeType = "platform"
	ScopeNetwork  ScopeType = "network"
	ScopeSite     ScopeType = "site"
)

type Scope struct {
	ScopeType ScopeType `json:"scope_type"`
	NetworkID string    `json:"-"`
	SiteID    string    `json:"-"`
}

type RoleKey string

const (
	RolePlatformAdmin RoleKey = "platform_admin"
	RoleNetworkAdmin  RoleKey = "network_admin"
	RoleAdmin         RoleKey = "admin"
	RoleUser          RoleKey = "user"
	RoleGuest         RoleKey = "guest"
)

type Action string

const (
	ActionRead   Action = "read"
	ActionWrite  Action = "write"
	ActionEdit   Action = "edit"
	ActionDelete Action = "delete"
)

var Actions = []Action{ActionRead, ActionWrite, ActionEdit, ActionDelete}

type OverrideState string

const (
	StateInherit OverrideState = "inherit"
	StateAllow   OverrideState = "allow"
	StateDeny    OverrideState = "deny"
)

type RoleDefinition struct {
	Key         RoleKey
	Name        string
	Description string
	Reserved    bool
	Hidden      bool
}

type GroupDefinition struct {
	Key         string
	Name        string
	Description string
	Order       int
}

type CapabilityDefinition struct {
	Key         string
	GroupKey    string
	Name        string
	Description string
	Scopes      []ScopeType
	Defaults    map[RoleKey][]Action
}

type Contribution struct {
	Owner        string
	Groups       []GroupDefinition
	Capabilities []CapabilityDefinition
}

type Actor struct {
	UserID        string
	NetworkID     string
	PlatformAdmin bool
	NetworkAdmin  bool
}

type OverrideRow struct {
	RoleID         string
	Scope          Scope
	RoleKey        RoleKey
	CapabilityKey  string
	Action         Action
	Effect         bool
	RoleUpdatedAt  time.Time
	GrantUpdatedAt time.Time
	HasCapability  bool
}

type PermissionState struct {
	Effective          bool          `json:"effective"`
	ExactState         OverrideState `json:"exact_state"`
	Source             string        `json:"source"`
	InheritedEffective bool          `json:"inherited_effective"`
	InheritedSource    string        `json:"inherited_source"`
}

type CapabilityActions struct {
	Read   PermissionState `json:"read"`
	Write  PermissionState `json:"write"`
	Edit   PermissionState `json:"edit"`
	Delete PermissionState `json:"delete"`
}

type CapabilityItem struct {
	Key         string            `json:"key"`
	Name        string            `json:"name"`
	Description string            `json:"description"`
	Actions     CapabilityActions `json:"actions"`
}

type CapabilityGroup struct {
	Key          string           `json:"key"`
	Name         string           `json:"name"`
	Description  string           `json:"description"`
	Capabilities []CapabilityItem `json:"capabilities"`
}

type RoleSummary struct {
	Key                RoleKey `json:"key"`
	Name               string  `json:"name"`
	Description        string  `json:"description"`
	Reserved           bool    `json:"reserved"`
	Editable           bool    `json:"editable"`
	CapabilityCount    int     `json:"capability_count"`
	AllowedActionCount int     `json:"allowed_action_count"`
	Source             string  `json:"source"`
	Revision           string  `json:"revision"`
}

type RolePage struct {
	Items []RoleSummary `json:"items"`
}

type RoleDetail struct {
	RoleSummary
	SelectedScope ScopeType         `json:"selected_scope"`
	Groups        []CapabilityGroup `json:"groups"`
}

type ActionOverrides struct {
	Read   OverrideState `json:"read"`
	Write  OverrideState `json:"write"`
	Edit   OverrideState `json:"edit"`
	Delete OverrideState `json:"delete"`
}

type CapabilityUpdate struct {
	Key     string          `json:"key"`
	Actions ActionOverrides `json:"actions"`
}

type UpdateInput struct {
	Scope        Scope              `json:"-"`
	Revision     string             `json:"revision"`
	Capabilities []CapabilityUpdate `json:"capabilities"`
}

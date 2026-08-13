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

type ActionDefinition struct {
	Key         Action
	Name        string
	Description string
	Order       int
}

type OverrideState string

const (
	StateInherit OverrideState = "inherit"
	StateAllow   OverrideState = "allow"
	StateDeny    OverrideState = "deny"
)

type RoleDefinition struct {
	Key             RoleKey
	Name            string
	Description     string
	Reserved        bool
	Hidden          bool
	Custom          bool
	Default         bool
	BaseRoleKey     RoleKey
	AssignmentCount int64
	Lineage         []RoleKey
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
	Actions     []ActionDefinition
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
	SiteAdmin     bool
	RoleKey       RoleKey
}

type DefinitionRow struct {
	Scope               Scope
	RoleKey             RoleKey
	State               string
	Name                string
	Description         string
	BaseRoleKey         RoleKey
	Default             bool
	UpdatedAt           time.Time
	ExpectedName        string
	ExpectedDescription string
	ExpectedBaseRoleKey RoleKey
	ExpectedDefault     bool
	AssignmentCount     int64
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

type CapabilityAction struct {
	Key         Action          `json:"key"`
	Name        string          `json:"name"`
	Description string          `json:"description"`
	State       PermissionState `json:"state"`
}

type CapabilityItem struct {
	Key         string             `json:"key"`
	Name        string             `json:"name"`
	Description string             `json:"description"`
	Actions     []CapabilityAction `json:"actions"`
}

type CapabilityGroup struct {
	Key          string           `json:"key"`
	Name         string           `json:"name"`
	Description  string           `json:"description"`
	Capabilities []CapabilityItem `json:"capabilities"`
}

type RoleSummary struct {
	Key                RoleKey  `json:"key"`
	Name               string   `json:"name"`
	Description        string   `json:"description"`
	Reserved           bool     `json:"reserved"`
	Editable           bool     `json:"editable"`
	CapabilityCount    int      `json:"capability_count"`
	AllowedActionCount int      `json:"allowed_action_count"`
	Source             string   `json:"source"`
	Revision           string   `json:"revision"`
	Custom             bool     `json:"custom"`
	Deletable          bool     `json:"deletable"`
	Default            bool     `json:"default"`
	BaseRoleKey        *RoleKey `json:"base_role_key"`
	AssignmentCount    int64    `json:"assignment_count"`
}

type RolePage struct {
	Items []RoleSummary `json:"items"`
}

type RoleDetail struct {
	RoleSummary
	SelectedScope ScopeType         `json:"selected_scope"`
	Groups        []CapabilityGroup `json:"groups"`
}

type ActionUpdate struct {
	Key   Action        `json:"key"`
	State OverrideState `json:"state"`
}

type CapabilityUpdate struct {
	Key     string         `json:"key"`
	Actions []ActionUpdate `json:"actions"`
}

type UpdateInput struct {
	Scope        Scope              `json:"-"`
	Revision     string             `json:"revision"`
	Capabilities []CapabilityUpdate `json:"capabilities"`
	Name         string             `json:"name"`
	Description  string             `json:"description"`
	BaseRoleKey  RoleKey            `json:"base_role_key"`
	Default      bool               `json:"is_default"`
}

type CreateInput struct {
	Scope       Scope   `json:"-"`
	Key         RoleKey `json:"key"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	BaseRoleKey RoleKey `json:"base_role_key"`
	Default     bool    `json:"is_default"`
}

type BulkDeleteInput struct {
	Scope    Scope     `json:"-"`
	RoleKeys []RoleKey `json:"role_keys"`
}

type BulkDeleteResult struct {
	DeletedRoleKeys []RoleKey `json:"deleted_role_keys"`
}

type BulkAssignInput struct {
	Scope   Scope    `json:"-"`
	UserIDs []string `json:"user_ids"`
	RoleKey RoleKey  `json:"role_key"`
}

type BulkAssignResult struct {
	UpdatedUserIDs []string `json:"updated_user_ids"`
	RoleKey        RoleKey  `json:"role_key"`
}

type RoleOption struct {
	Key  RoleKey `json:"key"`
	Name string  `json:"name"`
}

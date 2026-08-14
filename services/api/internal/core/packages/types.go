package packages

import "github.com/alumnicommons/platform/services/api/internal/core/pagination"

const HostAPIVersion = 1

type PackageType string

const (
	TypeModule   PackageType = "module"
	TypeTheme    PackageType = "theme"
	TypeLanguage PackageType = "language"
)

type ScopeType string

const (
	ScopePlatform ScopeType = "platform"
	ScopeNetwork  ScopeType = "network"
	ScopeSite     ScopeType = "site"
)

type LifecycleState string

const (
	StateInherit  LifecycleState = "inherit"
	StateEnabled  LifecycleState = "enabled"
	StateDisabled LifecycleState = "disabled"
)

type Scope struct {
	ScopeType ScopeType `json:"scope_type"`
	NetworkID string    `json:"network_id,omitempty"`
	SiteID    string    `json:"site_id,omitempty"`
}

type Dependency struct {
	Key     string `json:"key"`
	Version string `json:"version"`
}

type Manifest struct {
	Key           string       `json:"key"`
	Type          PackageType  `json:"type"`
	Name          string       `json:"name"`
	Summary       string       `json:"summary"`
	Version       string       `json:"version"`
	HostAPI       int          `json:"host_api"`
	AllowedScopes []ScopeType  `json:"allowed_scopes"`
	Dependencies  []Dependency `json:"dependencies"`
	Language      *Language    `json:"language,omitempty"`
}

// Language is the compiled identity and URL behavior owned by a language
// package. The Site's primary locale has no URL prefix; another active locale
// uses PathSegment as the first path segment.
type Language struct {
	Locale      string `json:"locale"`
	PathSegment string `json:"path_segment"`
}

type ActiveLanguage struct {
	PackageKey  string `json:"package_key"`
	Name        string `json:"name"`
	Locale      string `json:"locale"`
	PathSegment string `json:"path_segment"`
}

type Blocker struct {
	Code       string `json:"code"`
	Message    string `json:"message"`
	PackageKey string `json:"package_key,omitempty"`
}

type AdminItem struct {
	Manifest
	Available            bool           `json:"available"`
	SelectedScope        Scope          `json:"selected_scope"`
	ExactState           LifecycleState `json:"exact_state"`
	EffectiveState       LifecycleState `json:"effective_state"`
	EffectiveSourceScope *Scope         `json:"effective_source_scope"`
	Revision             string         `json:"revision"`
	Blockers             []Blocker      `json:"blockers"`
}

type AdminPage struct {
	Items []AdminItem     `json:"items"`
	Page  pagination.Page `json:"page"`
}

type ListInput struct {
	Scope        Scope
	Type         PackageType
	State        LifecycleState
	Availability string
	Search       string
	Limit        int
	Offset       int
}

type UpdateStateInput struct {
	Scope        Scope          `json:"-"`
	DesiredState LifecycleState `json:"desired_state"`
	Revision     string         `json:"revision"`
}

type ScopeSelection struct {
	ScopeType ScopeType `json:"scope_type"`
}

type Actor struct {
	UserID        string
	NetworkID     string
	PlatformAdmin bool
	NetworkAdmin  bool
	SiteAdmin     bool
}

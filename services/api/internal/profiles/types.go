package profiles

import (
	"errors"
	"time"
)

var (
	ErrSiteReadOnly              = errors.New("site profile configuration is read-only")
	ErrNetworkScopeRequired      = errors.New("network administrator scope is required")
	ErrPlatformSchemaUnavailable = errors.New("an active Platform profile schema is required")
	ErrDraftNotFound             = errors.New("network profile draft was not found")
	ErrInvalidDraft              = errors.New("invalid network profile draft")
	ErrConcurrentUpdate          = errors.New("profile draft was changed by another request")
)

type ScopeType string

const (
	ScopePlatform ScopeType = "platform"
	ScopeNetwork  ScopeType = "network"
	ScopeSite     ScopeType = "site"
)

type Visibility string

const (
	VisibilityPublic  Visibility = "public"
	VisibilityNetwork Visibility = "network"
	VisibilityPrivate Visibility = "private"
)

type SectionPresentationDTO struct {
	Label       *string `json:"label,omitempty"`
	Description *string `json:"description,omitempty"`
	Hidden      *bool   `json:"hidden,omitempty"`
	SortOrder   *int    `json:"sort_order,omitempty"`
}

type PresentationDTO struct {
	Layout           string                            `json:"layout,omitempty"`
	SectionOverrides map[string]SectionPresentationDTO `json:"section_overrides,omitempty"`
}

type SectionDTO struct {
	ID                  string    `json:"id,omitempty"`
	Key                 string    `json:"key"`
	Label               string    `json:"label"`
	Description         string    `json:"description,omitempty"`
	IconKey             string    `json:"icon_key,omitempty"`
	SortOrder           int       `json:"sort_order"`
	IsSystem            bool      `json:"is_system"`
	AllowNetworkHide    bool      `json:"allow_network_hide"`
	AllowNetworkRelabel bool      `json:"allow_network_relabel"`
	AllowNetworkReorder bool      `json:"allow_network_reorder"`
	Origin              ScopeType `json:"origin"`
	Hidden              bool      `json:"hidden"`
}

type FieldDTO struct {
	ID                 string         `json:"id,omitempty"`
	Key                string         `json:"key"`
	Label              string         `json:"label"`
	Type               string         `json:"type"`
	GroupKey           string         `json:"group_key,omitempty"`
	HelpText           string         `json:"help_text,omitempty"`
	SortOrder          int            `json:"sort_order"`
	IsRequired         bool           `json:"is_required"`
	IsUnique           bool           `json:"is_unique"`
	IsSearchable       bool           `json:"is_searchable"`
	IsRepeatable       bool           `json:"is_repeatable"`
	IsFilterable       bool           `json:"is_filterable"`
	IsSensitive        bool           `json:"is_sensitive"`
	IsMemberEditable   bool           `json:"is_member_editable"`
	DefaultVisibility  Visibility     `json:"default_visibility"`
	AllowedVisibility  []Visibility   `json:"allowed_visibility,omitempty"`
	Validation         map[string]any `json:"validation,omitempty"`
	Options            []any          `json:"options,omitempty"`
	Origin             ScopeType      `json:"origin"`
	Protected          bool           `json:"protected"`
	Hidden             bool           `json:"hidden"`
	CompletionWeight   int            `json:"completion_weight,omitempty"`
	CompletionRequired bool           `json:"completion_required"`
}

type SchemaDTO struct {
	BindingID    string          `json:"binding_id,omitempty"`
	SchemaID     string          `json:"schema_id,omitempty"`
	Scope        ScopeType       `json:"scope"`
	NetworkID    string          `json:"network_id,omitempty"`
	SchemaKey    string          `json:"schema_key"`
	Name         string          `json:"name"`
	Description  string          `json:"description,omitempty"`
	Version      int             `json:"version"`
	Status       string          `json:"status"`
	IsSystem     bool            `json:"is_system"`
	Presentation PresentationDTO `json:"presentation"`
	Sections     []SectionDTO    `json:"sections"`
	Fields       []FieldDTO      `json:"fields"`
	PublishedAt  *time.Time      `json:"published_at,omitempty"`
	UpdatedAt    time.Time       `json:"updated_at"`
}

type FieldPolicyDTO struct {
	FieldID                string       `json:"field_id,omitempty"`
	FieldKey               string       `json:"field_key"`
	LabelOverride          *string      `json:"label_override,omitempty"`
	HelpTextOverride       *string      `json:"help_text_override,omitempty"`
	SortOrderOverride      *int         `json:"sort_order_override,omitempty"`
	Hidden                 bool         `json:"hidden"`
	RequiredOverride       *bool        `json:"required_override,omitempty"`
	MemberEditableOverride *bool        `json:"member_editable_override,omitempty"`
	AllowedVisibility      []Visibility `json:"allowed_visibility"`
	DefaultVisibility      *Visibility  `json:"default_visibility,omitempty"`
	Locked                 bool         `json:"locked"`
}

type CompletionRuleDTO struct {
	FieldID  string `json:"field_id,omitempty"`
	FieldKey string `json:"field_key"`
	Weight   int    `json:"weight"`
	Required bool   `json:"required"`
}

type ResolvedSchemaDTO struct {
	PlatformBindingID string          `json:"platform_binding_id"`
	NetworkBindingID  string          `json:"network_binding_id,omitempty"`
	NetworkSchemaKey  string          `json:"network_schema_key,omitempty"`
	NetworkSchemaName string          `json:"network_schema_name,omitempty"`
	NetworkID         string          `json:"network_id"`
	SiteID            string          `json:"site_id,omitempty"`
	Version           string          `json:"version"`
	Presentation      PresentationDTO `json:"presentation"`
	Sections          []SectionDTO    `json:"sections"`
	Fields            []FieldDTO      `json:"fields"`
}

type SectionInput struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	IconKey     string `json:"icon_key,omitempty"`
	SortOrder   int    `json:"sort_order"`
}

type FieldInput struct {
	Key               string         `json:"key"`
	Label             string         `json:"label"`
	Type              string         `json:"type"`
	GroupKey          string         `json:"group_key"`
	HelpText          string         `json:"help_text,omitempty"`
	SortOrder         int            `json:"sort_order"`
	IsRequired        bool           `json:"is_required"`
	IsUnique          bool           `json:"is_unique"`
	IsSearchable      bool           `json:"is_searchable"`
	IsRepeatable      bool           `json:"is_repeatable"`
	IsFilterable      bool           `json:"is_filterable"`
	IsSensitive       bool           `json:"is_sensitive"`
	IsMemberEditable  bool           `json:"is_member_editable"`
	DefaultVisibility Visibility     `json:"default_visibility"`
	Validation        map[string]any `json:"validation,omitempty"`
	Options           []any          `json:"options,omitempty"`
}

type NetworkDraftInput struct {
	SchemaKey         string              `json:"schema_key"`
	Name              string              `json:"name"`
	Description       string              `json:"description,omitempty"`
	Presentation      PresentationDTO     `json:"presentation"`
	Sections          []SectionInput      `json:"sections"`
	Fields            []FieldInput        `json:"fields"`
	Policies          []FieldPolicyDTO    `json:"policies"`
	CompletionRules   []CompletionRuleDTO `json:"completion_rules"`
	ExpectedUpdatedAt *time.Time          `json:"expected_updated_at,omitempty"`
	CorrelationID     string              `json:"-"`
}

type NetworkDraftDTO struct {
	Schema          SchemaDTO           `json:"schema"`
	Policies        []FieldPolicyDTO    `json:"policies"`
	CompletionRules []CompletionRuleDTO `json:"completion_rules"`
}

package admin

import (
	"encoding/json"
	"errors"
	"time"
)

var (
	ErrInvalidInput       = errors.New("invalid admin input")
	ErrInvalidScope       = errors.New("invalid admin scope")
	ErrSiteOutsideNetwork = errors.New("site does not belong to Network")
	ErrContentNotFound    = errors.New("content not found in admin scope")
	ErrRevisionNotFound   = errors.New("content revision not found in admin scope")
	ErrModuleNotFound     = errors.New("approved module not found")
	ErrModuleInstalled    = errors.New("module is already installed in scope")
	ErrModuleNotInstalled = errors.New("module is not installed in scope")
	ErrInvalidTransition  = errors.New("invalid state transition")
	ErrNoStateChange      = errors.New("requested state is already active")
	ErrConcurrentUpdate   = errors.New("resource was changed by another administrator")
	ErrNetworkNotFound    = errors.New("network not found")
	ErrSiteNotFound       = errors.New("site not found")
	ErrAlreadyExists      = errors.New("resource already exists")
)

// Permission keys live in internal/authz (the single catalog contract);
// routes check them before invoking a method and RLS remains the independent
// tenant boundary.

type DashboardSummaryDTO struct {
	NetworkID           string     `json:"network_id"`
	SiteID              string     `json:"site_id"`
	Scope               string     `json:"scope"`
	SiteCount           int64      `json:"site_count"`
	ActiveMemberCount   int64      `json:"active_member_count"`
	ContentCount        int64      `json:"content_count"`
	PublishedCount      int64      `json:"published_count"`
	PendingCommentCount int64      `json:"pending_comment_count"`
	EnabledModuleCount  int64      `json:"enabled_module_count"`
	LastAuditAt         *time.Time `json:"last_audit_at,omitempty"`
}

type PageInfoDTO struct {
	Limit  int   `json:"limit"`
	Offset int   `json:"offset"`
	Total  int64 `json:"total"`
}

type PlatformDashboardDTO struct {
	NetworkCount          int64 `json:"network_count"`
	SiteCount             int64 `json:"site_count"`
	ActiveDomainCount     int64 `json:"active_domain_count"`
	ActiveMemberCount     int64 `json:"active_member_count"`
	PublishedContentCount int64 `json:"published_content_count"`
	MemberNetworkCount    int64 `json:"member_network_count"`
}

type PlatformNetworkDTO struct {
	ID                string    `json:"id"`
	Name              string    `json:"name"`
	Slug              string    `json:"slug"`
	Status            string    `json:"status"`
	DefaultLocale     string    `json:"default_locale"`
	DefaultTimezone   string    `json:"default_timezone"`
	PrimarySiteID     string    `json:"primary_site_id,omitempty"`
	PrimarySiteName   string    `json:"primary_site_name,omitempty"`
	PrimaryHostname   string    `json:"primary_hostname,omitempty"`
	PrimaryPath       string    `json:"primary_path,omitempty"`
	PrimaryAddress    string    `json:"primary_address,omitempty"`
	SiteCount         int64     `json:"site_count"`
	ActiveMemberCount int64     `json:"active_member_count"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

type PlatformNetworkPageDTO struct {
	Items []PlatformNetworkDTO `json:"items"`
	Page  PageInfoDTO          `json:"page"`
}

type PlatformSiteDTO struct {
	ID              string    `json:"id"`
	NetworkID       string    `json:"network_id"`
	NetworkName     string    `json:"network_name"`
	Name            string    `json:"name"`
	Slug            string    `json:"slug"`
	Status          string    `json:"status"`
	DefaultLocale   string    `json:"default_locale"`
	Surface         string    `json:"surface"`
	PrimaryHostname string    `json:"primary_hostname,omitempty"`
	PrimaryPath     string    `json:"primary_path,omitempty"`
	SiteAddress     string    `json:"site_address,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

type CreatePlatformNetworkInput struct {
	Name            string `json:"name"`
	Slug            string `json:"slug"`
	AdminEmail      string `json:"admin_email"`
	DefaultLocale   string `json:"default_locale"`
	DefaultTimezone string `json:"default_timezone"`
	CorrelationID   string `json:"correlation_id"`
}

type CreatePlatformSiteInput struct {
	NetworkID     string `json:"network_id"`
	Name          string `json:"name"`
	Slug          string `json:"slug"`
	SiteAddress   string `json:"site_address"`
	AdminEmail    string `json:"admin_email"`
	DefaultLocale string `json:"default_locale"`
	MakePrimary   bool   `json:"make_primary"`
	CorrelationID string `json:"correlation_id"`
}

type UpdatePlatformSiteInput struct {
	NetworkID     string `json:"network_id"`
	Name          string `json:"name"`
	Slug          string `json:"slug"`
	SiteAddress   string `json:"site_address"`
	Status        string `json:"status"`
	DefaultLocale string `json:"default_locale"`
	CorrelationID string `json:"correlation_id"`
}

type PlatformResourceResultDTO struct {
	ID string `json:"id"`
}

type PlatformSitePageDTO struct {
	Items []PlatformSiteDTO `json:"items"`
	Page  PageInfoDTO       `json:"page"`
}

type PrimarySiteInput struct {
	SiteID        string `json:"site_id"`
	CorrelationID string `json:"correlation_id"`
}

type PrimarySiteResultDTO struct {
	NetworkID     string `json:"network_id"`
	PrimarySiteID string `json:"primary_site_id,omitempty"`
	SurfaceRule   string `json:"surface_rule"`
}

type SiteDTO struct {
	ID              string    `json:"id"`
	NetworkID       string    `json:"network_id"`
	Name            string    `json:"name"`
	Slug            string    `json:"slug"`
	Status          string    `json:"status"`
	DefaultLocale   string    `json:"default_locale"`
	PrimaryHostname string    `json:"primary_hostname,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

type SitePageDTO struct {
	Items []SiteDTO   `json:"items"`
	Page  PageInfoDTO `json:"page"`
}

type ListInput struct {
	Limit  int
	Offset int
}

type ContentFilter struct {
	ListInput
	Status  string
	TypeKey string
	Search  string
}

type ContentDTO struct {
	ID            string     `json:"id"`
	NetworkID     string     `json:"network_id"`
	SiteID        string     `json:"site_id"`
	TypeDefID     string     `json:"type_def_id"`
	TypeKey       string     `json:"type_key"`
	Title         string     `json:"title"`
	Slug          string     `json:"slug"`
	BodyMarkdown  string     `json:"body_markdown"`
	Status        string     `json:"status"`
	PublishedAt   *time.Time `json:"published_at,omitempty"`
	RevisionCount int        `json:"revision_count"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

type ContentPageDTO struct {
	Items []ContentDTO `json:"items"`
	Page  PageInfoDTO  `json:"page"`
}

type CreateContentInput struct {
	TypeDefID     string `json:"type_def_id"`
	Title         string `json:"title"`
	Slug          string `json:"slug"`
	BodyMarkdown  string `json:"body_markdown"`
	CorrelationID string `json:"correlation_id"`
}

type UpdateContentStatusInput struct {
	Status            string     `json:"status"`
	PublishAt         *time.Time `json:"publish_at,omitempty"`
	ExpectedUpdatedAt *time.Time `json:"expected_updated_at,omitempty"`
	CorrelationID     string     `json:"correlation_id"`
}

type RestoreRevisionInput struct {
	ExpectedUpdatedAt *time.Time `json:"expected_updated_at,omitempty"`
	CorrelationID     string     `json:"correlation_id"`
}

type ModuleDTO struct {
	ID             string          `json:"id"`
	Key            string          `json:"key"`
	Name           string          `json:"name"`
	Version        string          `json:"version"`
	Manifest       json.RawMessage `json:"manifest"`
	CatalogStatus  string          `json:"catalog_status"`
	InstallationID string          `json:"installation_id,omitempty"`
	InstallStatus  string          `json:"install_status,omitempty"`
	InstalledAt    *time.Time      `json:"installed_at,omitempty"`
}

type ModuleMutationInput struct {
	Config        json.RawMessage `json:"config,omitempty"`
	CorrelationID string          `json:"correlation_id"`
}

type AuditFilter struct {
	ListInput
	ActionKey   string
	SubjectType string
}

type AuditDTO struct {
	ID             string          `json:"id"`
	NetworkID      string          `json:"network_id"`
	SiteID         string          `json:"site_id,omitempty"`
	ActorAccountID string          `json:"actor_account_id,omitempty"`
	ActionKey      string          `json:"action_key"`
	SubjectType    string          `json:"subject_type"`
	SubjectID      string          `json:"subject_id,omitempty"`
	CorrelationID  string          `json:"correlation_id"`
	Before         json.RawMessage `json:"before,omitempty"`
	After          json.RawMessage `json:"after,omitempty"`
	CreatedAt      time.Time       `json:"created_at"`
}

type AuditPageDTO struct {
	Items []AuditDTO  `json:"items"`
	Page  PageInfoDTO `json:"page"`
}

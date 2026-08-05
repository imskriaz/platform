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
)

// Permission keys are intentionally stable route-to-service contracts. Route
// middleware remains responsible for checking them before invoking a method;
// database RLS remains the independent tenant boundary.
const (
	PermissionDashboardRead = "admin.dashboard.read"
	PermissionSitesRead     = "admin.sites.read"
	PermissionContentRead   = "cms.content.read"
	PermissionContentCreate = "cms.content.create"
	PermissionContentUpdate = "cms.content.update"
	PermissionModulesRead   = "admin.modules.read"
	PermissionModulesManage = "admin.modules.manage"
	PermissionAuditRead     = "admin.audit.read"
	PermissionDatabaseRead  = "admin.database.read"
)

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

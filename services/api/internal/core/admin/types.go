package admin

import (
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
)

type Page = pagination.Page
type ListInput struct {
	Limit  int
	Offset int
	Search string
}
type Network struct {
	ID                string    `json:"id"`
	Name              string    `json:"name"`
	Slug              string    `json:"slug"`
	Status            string    `json:"status"`
	DefaultLocale     string    `json:"default_locale"`
	DefaultTimezone   string    `json:"default_timezone"`
	PrimarySiteID     string    `json:"primary_site_id,omitempty"`
	PrimarySiteName   string    `json:"primary_site_name,omitempty"`
	PrimaryHostname   string    `json:"primary_hostname,omitempty"`
	PrimaryPathPrefix string    `json:"primary_path_prefix,omitempty"`
	SiteCount         int64     `json:"site_count"`
	ActiveUserCount   int64     `json:"active_user_count"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}
type NetworkPage struct {
	Items []Network `json:"items"`
	Page  Page      `json:"page"`
}
type Site struct {
	ID            string    `json:"id"`
	NetworkID     string    `json:"network_id"`
	NetworkName   string    `json:"network_name"`
	Name          string    `json:"name"`
	Slug          string    `json:"slug"`
	Hostname      string    `json:"hostname"`
	PathPrefix    string    `json:"path_prefix"`
	Primary       bool      `json:"primary"`
	Status        string    `json:"status"`
	DefaultLocale string    `json:"default_locale"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}
type SitePage struct {
	Items []Site `json:"items"`
	Page  Page   `json:"page"`
}
type Dashboard struct {
	NetworkCount        int64 `json:"network_count"`
	SiteCount           int64 `json:"site_count"`
	ActiveUserCount     int64 `json:"active_user_count"`
	PublishedPostCount  int64 `json:"published_post_count"`
	EnabledPackageCount int64 `json:"enabled_package_count"`
}
type CreateNetwork struct {
	Name            string `json:"name"`
	Slug            string `json:"slug"`
	DefaultLocale   string `json:"default_locale"`
	DefaultTimezone string `json:"default_timezone"`
}
type CreateSite struct {
	NetworkID     string `json:"network_id"`
	Name          string `json:"name"`
	Slug          string `json:"slug"`
	Hostname      string `json:"hostname"`
	PathPrefix    string `json:"path_prefix"`
	DefaultLocale string `json:"default_locale"`
	Primary       bool   `json:"primary"`
}
type UpdateSite struct {
	NetworkID     string `json:"network_id"`
	Name          string `json:"name"`
	Slug          string `json:"slug"`
	Hostname      string `json:"hostname"`
	PathPrefix    string `json:"path_prefix"`
	Status        string `json:"status"`
	DefaultLocale string `json:"default_locale"`
}
type Resource struct {
	ID string `json:"id"`
}

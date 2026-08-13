package admin

import (
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
)

type Page = pagination.Page
type ListInput struct {
	Limit     int
	Offset    int
	Search    string
	NetworkID string
}
type Network struct {
	ID              string    `json:"id"`
	Name            string    `json:"name"`
	Status          string    `json:"status"`
	DefaultLocale   string    `json:"default_locale"`
	DefaultTimezone string    `json:"default_timezone"`
	PrimarySiteID   string    `json:"primary_site_id,omitempty"`
	PrimarySiteName string    `json:"primary_site_name,omitempty"`
	PrimaryURL      string    `json:"primary_url,omitempty"`
	SiteCount       int64     `json:"site_count"`
	ActiveUserCount int64     `json:"active_user_count"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}
type NetworkPage struct {
	Items []Network `json:"items"`
	Page  Page      `json:"page"`
}
type Site struct {
	ID                  string    `json:"id"`
	NetworkID           string    `json:"network_id"`
	NetworkName         string    `json:"network_name"`
	Name                string    `json:"name"`
	URL                 string    `json:"url"`
	IconURL             string    `json:"icon_url,omitempty"`
	URLAliases          []string  `json:"url_aliases"`
	Primary             bool      `json:"primary"`
	Status              string    `json:"status"`
	Locale              string    `json:"locale"`
	Timezone            string    `json:"timezone"`
	Tagline             string    `json:"tagline"`
	AdministrationEmail string    `json:"administration_email"`
	DateFormat          string    `json:"date_format"`
	IconAssetID         *string   `json:"icon_asset_id"`
	CreatedAt           time.Time `json:"created_at"`
	UpdatedAt           time.Time `json:"updated_at"`
}
type SitePage struct {
	Items []Site `json:"items"`
	Page  Page   `json:"page"`
}
type Dashboard struct {
	NetworkCount       int64 `json:"network_count"`
	SiteCount          int64 `json:"site_count"`
	ActiveUserCount    int64 `json:"active_user_count"`
	PublishedPostCount int64 `json:"published_post_count"`
}
type CreateNetwork struct {
	Name            string            `json:"name"`
	DefaultLocale   string            `json:"default_locale"`
	DefaultTimezone string            `json:"default_timezone"`
	RootSite        SiteConfiguration `json:"root_site"`
}
type SiteConfiguration struct {
	Name                string   `json:"name"`
	URL                 string   `json:"url"`
	URLAliases          []string `json:"url_aliases"`
	Tagline             string   `json:"tagline"`
	AdministrationEmail string   `json:"administration_email"`
	Locale              string   `json:"locale"`
	Timezone            string   `json:"timezone"`
	DateFormat          string   `json:"date_format"`
	IconAssetID         *string  `json:"icon_asset_id"`
}
type CreateSite struct {
	NetworkID string `json:"network_id"`
	SiteConfiguration
	Status string `json:"status"`
}

// CreateNetworkSite deliberately omits NetworkID. The owning Network is
// resolved from the request host and cannot be selected by a client.
type CreateNetworkSite struct {
	SiteConfiguration
	Status string `json:"status"`
}
type UpdateSite struct {
	SiteConfiguration
	Status string `json:"status"`
}

// UpdateNetworkSite is bounded to the host-resolved Network. Network
// administrators may change the canonical address and lifecycle of its Sites;
// the permanent primary root identity remains protected by database invariants.
type UpdateNetworkSite struct {
	SiteConfiguration
	Status string `json:"status"`
}
type Resource struct {
	ID string `json:"id"`
}

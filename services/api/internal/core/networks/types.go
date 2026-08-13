package networks

import "github.com/alumnicommons/platform/services/api/internal/core/pagination"

type Network struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	PrimarySiteName string `json:"primary_site_name,omitempty"`
	URL             string `json:"url,omitempty"`
	CanAdminister   bool   `json:"can_administer"`
	Sites           []Site `json:"sites"`
}

type Site struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	URL     string `json:"url"`
	IconURL string `json:"icon_url,omitempty"`
}

type Page struct {
	Items []Network       `json:"items"`
	Page  pagination.Page `json:"page"`
}

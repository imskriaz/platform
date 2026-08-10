package networks

import "github.com/alumnicommons/platform/services/api/internal/core/pagination"

type Network struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	Slug            string `json:"slug"`
	PrimarySiteName string `json:"primary_site_name,omitempty"`
	Hostname        string `json:"hostname,omitempty"`
	PathPrefix      string `json:"path_prefix,omitempty"`
}

type Page struct {
	Items []Network       `json:"items"`
	Page  pagination.Page `json:"page"`
}

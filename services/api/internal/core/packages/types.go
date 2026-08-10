package packages

import "github.com/alumnicommons/platform/services/api/internal/core/pagination"

type Package struct {
	ID          string `json:"id"`
	ScopeType   string `json:"scope_type"`
	PackageKey  string `json:"package_key"`
	PackageType string `json:"package_type"`
	Status      string `json:"status"`
}

type Page struct {
	Items []Package       `json:"items"`
	Page  pagination.Page `json:"page"`
}

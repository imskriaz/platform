package taxonomy

import (
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
)

const (
	TaxonomyCategory = "category"
	TaxonomyTag      = "tag"

	StatusActive   = "active"
	StatusInactive = "inactive"
)

type Term struct {
	ID           string    `json:"id"`
	NetworkID    string    `json:"network_id"`
	ParentTermID *string   `json:"parent_term_id,omitempty"`
	Taxonomy     string    `json:"taxonomy"`
	Name         string    `json:"name"`
	Slug         string    `json:"slug"`
	Description  string    `json:"description,omitempty"`
	SortOrder    int       `json:"sort_order"`
	Status       string    `json:"status"`
	PostCount    int64     `json:"post_count"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	Revision     string    `json:"revision"`
}

type Page struct {
	Items []Term          `json:"items"`
	Page  pagination.Page `json:"page"`
}

type ListInput struct {
	Taxonomy string
	Status   string
	Search   string
	Limit    int
	Offset   int
}

type CreateInput struct {
	Taxonomy     string  `json:"taxonomy"`
	ParentTermID *string `json:"parent_term_id"`
	Name         string  `json:"name"`
	Slug         string  `json:"slug"`
	Description  string  `json:"description"`
	SortOrder    int     `json:"sort_order"`
}

type UpdateInput struct {
	Revision     string  `json:"revision"`
	ParentTermID *string `json:"parent_term_id"`
	Name         string  `json:"name"`
	Slug         string  `json:"slug"`
	Description  string  `json:"description"`
	SortOrder    int     `json:"sort_order"`
	Status       string  `json:"status"`
}

type Assignment struct {
	Taxonomy string   `json:"taxonomy"`
	TermIDs  []string `json:"term_ids"`
}

type ReplaceAssignmentInput struct {
	Taxonomy        string   `json:"taxonomy"`
	ExpectedTermIDs []string `json:"expected_term_ids"`
	TermIDs         []string `json:"term_ids"`
}

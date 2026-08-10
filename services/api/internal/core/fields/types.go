package fields

import "github.com/alumnicommons/platform/services/api/internal/core/pagination"

type Field struct {
	ID           string `json:"id"`
	FieldGroupID string `json:"field_group_id"`
	FieldKey     string `json:"field_key"`
	Label        string `json:"label"`
	FieldType    string `json:"field_type"`
	IsRequired   bool   `json:"is_required"`
	IsSearchable bool   `json:"is_searchable"`
	SortOrder    int32  `json:"sort_order"`
}

type Page struct {
	Items []Group         `json:"items"`
	Page  pagination.Page `json:"page"`
}

type Group struct {
	ID            string  `json:"id"`
	ParentGroupID string  `json:"parent_group_id,omitempty"`
	ContextKey    string  `json:"context_key"`
	SchemaKey     string  `json:"schema_key"`
	GroupKey      string  `json:"group_key"`
	Label         string  `json:"label"`
	Fields        []Field `json:"fields"`
}

package users

import "github.com/alumnicommons/platform/services/api/internal/core/pagination"

type User struct {
	ID          string `json:"id"`
	NetworkID   string `json:"network_id"`
	Email       string `json:"email"`
	DisplayName string `json:"display_name"`
	MemberSlug  string `json:"member_slug"`
	Headline    string `json:"headline,omitempty"`
	Role        string `json:"role"`
	Status      string `json:"status"`
}

type Page struct {
	Items []User          `json:"items"`
	Page  pagination.Page `json:"page"`
}

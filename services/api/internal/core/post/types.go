package post

import (
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
)

type Post struct {
	ID           string     `json:"id"`
	NetworkID    string     `json:"network_id"`
	SiteID       string     `json:"site_id"`
	PostType     string     `json:"post_type"`
	Title        string     `json:"title"`
	Slug         string     `json:"slug"`
	Excerpt      string     `json:"excerpt,omitempty"`
	BodyMarkdown string     `json:"body_markdown"`
	Status       string     `json:"status"`
	PublishedAt  *time.Time `json:"published_at,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

type Page struct {
	Items []Post          `json:"items"`
	Page  pagination.Page `json:"page"`
}

type CreateInput struct {
	PostType     string `json:"post_type"`
	Title        string `json:"title"`
	Slug         string `json:"slug"`
	Excerpt      string `json:"excerpt"`
	BodyMarkdown string `json:"body_markdown"`
}

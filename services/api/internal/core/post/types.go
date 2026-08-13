package post

import (
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
)

const (
	TypePost = "post"
	TypePage = "page"

	StatusDraft     = "draft"
	StatusPublished = "published"
	StatusArchived  = "archived"
)

type Post struct {
	ID           string     `json:"id"`
	NetworkID    string     `json:"network_id"`
	SiteID       string     `json:"site_id"`
	AuthorUserID string     `json:"author_user_id"`
	PostType     string     `json:"post_type"`
	Title        string     `json:"title"`
	Slug         string     `json:"slug"`
	Excerpt      string     `json:"excerpt,omitempty"`
	BodyMarkdown string     `json:"body_markdown"`
	Status       string     `json:"status"`
	PublishedAt  *time.Time `json:"published_at,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	Revision     string     `json:"revision"`
}

type Page struct {
	Items []Post          `json:"items"`
	Page  pagination.Page `json:"page"`
}

type PublishedPost struct {
	ID           string     `json:"id"`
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

type PublishedPage struct {
	Items []PublishedPost `json:"items"`
	Page  pagination.Page `json:"page"`
}

type CreateInput struct {
	PostType     string `json:"post_type"`
	Title        string `json:"title"`
	Slug         string `json:"slug"`
	Excerpt      string `json:"excerpt"`
	BodyMarkdown string `json:"body_markdown"`
}

type UpdateInput struct {
	Revision     string `json:"revision"`
	Title        string `json:"title"`
	Slug         string `json:"slug"`
	Excerpt      string `json:"excerpt"`
	BodyMarkdown string `json:"body_markdown"`
	Status       string `json:"status"`
}

type ListInput struct {
	PostType string
	Status   string
	Search   string
	Limit    int
	Offset   int
}

type AccessFilter struct {
	UserID          string
	ReadOwn         bool
	ReadOthers      bool
	ReadUnpublished bool
}

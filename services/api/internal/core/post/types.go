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
	ID                  string        `json:"id"`
	NetworkID           string        `json:"network_id"`
	SiteID              string        `json:"site_id"`
	AuthorUserID        string        `json:"author_user_id"`
	AuthorSlug          string        `json:"-"`
	PostType            string        `json:"post_type"`
	Locale              string        `json:"locale"`
	PrimaryLocale       string        `json:"-"`
	PermalinkPath       string        `json:"permalink_path"`
	TranslationGroupID  string        `json:"translation_group_id"`
	Translations        []Translation `json:"translations"`
	Title               string        `json:"title"`
	Slug                string        `json:"slug"`
	Excerpt             string        `json:"excerpt,omitempty"`
	BodyMarkdown        string        `json:"body_markdown"`
	CategoryTermIDs     []string      `json:"category_term_ids"`
	TagTermIDs          []string      `json:"tag_term_ids"`
	PrimaryCategorySlug string        `json:"-"`
	DistributionSiteIDs []string      `json:"distribution_site_ids"`
	Status              string        `json:"status"`
	Visibility          string        `json:"visibility"`
	PublishedAt         *time.Time    `json:"published_at,omitempty"`
	CreatedAt           time.Time     `json:"created_at"`
	UpdatedAt           time.Time     `json:"updated_at"`
	Revision            string        `json:"revision"`
}

type Translation struct {
	PostID string `json:"post_id"`
	Locale string `json:"locale"`
	Title  string `json:"title"`
	Status string `json:"status"`
}

type Page struct {
	Items []Post          `json:"items"`
	Page  pagination.Page `json:"page"`
}

type PublishedPost struct {
	ID                  string     `json:"id"`
	AuthorUserID        string     `json:"-"`
	AuthorSlug          string     `json:"-"`
	PostType            string     `json:"post_type"`
	SourceSiteID        string     `json:"source_site_id"`
	Locale              string     `json:"locale"`
	PrimaryLocale       string     `json:"-"`
	PermalinkPath       string     `json:"permalink_path"`
	Title               string     `json:"title"`
	Slug                string     `json:"slug"`
	Excerpt             string     `json:"excerpt,omitempty"`
	BodyMarkdown        string     `json:"body_markdown"`
	CategoryTermIDs     []string   `json:"category_term_ids"`
	TagTermIDs          []string   `json:"tag_term_ids"`
	PrimaryCategorySlug string     `json:"-"`
	Status              string     `json:"status"`
	Visibility          string     `json:"visibility"`
	PublishedAt         *time.Time `json:"published_at,omitempty"`
	CreatedAt           time.Time  `json:"created_at"`
	UpdatedAt           time.Time  `json:"updated_at"`
}

type PublishedPage struct {
	Items []PublishedPost `json:"items"`
	Page  pagination.Page `json:"page"`
}

type CreateInput struct {
	PostType            string   `json:"post_type"`
	Locale              string   `json:"locale"`
	TranslationPostID   *string  `json:"translation_post_id"`
	Visibility          string   `json:"visibility"`
	Title               string   `json:"title"`
	Slug                string   `json:"slug"`
	Excerpt             string   `json:"excerpt"`
	BodyMarkdown        string   `json:"body_markdown"`
	CategoryTermIDs     []string `json:"category_term_ids"`
	TagTermIDs          []string `json:"tag_term_ids"`
	DistributionSiteIDs []string `json:"distribution_site_ids"`
}

type UpdateInput struct {
	Revision                string     `json:"revision"`
	Locale                  string     `json:"locale"`
	TranslationPostID       *string    `json:"translation_post_id"`
	Title                   string     `json:"title"`
	Slug                    string     `json:"slug"`
	Excerpt                 string     `json:"excerpt"`
	BodyMarkdown            string     `json:"body_markdown"`
	ExpectedCategoryTermIDs []string   `json:"expected_category_term_ids"`
	ExpectedTagTermIDs      []string   `json:"expected_tag_term_ids"`
	CategoryTermIDs         []string   `json:"category_term_ids"`
	TagTermIDs              []string   `json:"tag_term_ids"`
	DistributionSiteIDs     []string   `json:"distribution_site_ids"`
	Status                  string     `json:"status"`
	Visibility              string     `json:"visibility"`
	PublishedAt             *time.Time `json:"published_at"`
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

type EditorOptionsInput struct {
	PostType      string
	Locale        string
	Search        string
	ExcludePostID string
	Limit         int
}

type SiteOption struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	URL           string `json:"url"`
	PrimaryLocale string `json:"primary_locale"`
}

type TranslationCandidate struct {
	PostID string `json:"post_id"`
	Locale string `json:"locale"`
	Title  string `json:"title"`
	Status string `json:"status"`
}

type LanguageOption struct {
	PackageKey  string `json:"package_key"`
	Name        string `json:"name"`
	Locale      string `json:"locale"`
	PathSegment string `json:"path_segment"`
}

type EditorOptions struct {
	NetworkID             string                 `json:"network_id"`
	NetworkName           string                 `json:"network_name"`
	PrimaryLocale         string                 `json:"primary_locale"`
	Languages             []LanguageOption       `json:"languages"`
	DistributionSites     []SiteOption           `json:"distribution_sites"`
	TranslationCandidates []TranslationCandidate `json:"translation_candidates"`
}

type LanguageActor struct {
	UserID        string
	NetworkID     string
	PlatformAdmin bool
	NetworkAdmin  bool
}

type LanguageScope struct {
	NetworkID string
	SiteID    string
}

type PermalinkSettings struct {
	Structure string
}

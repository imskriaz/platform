package post

import (
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestNormalizeCreateInputCanonicalizesTermIDs(t *testing.T) {
	input, err := normalizeCreateInput(CreateInput{PostType: TypePost, Locale: "en", Visibility: VisibilityPublic, Title: "Post", Slug: "post", CategoryTermIDs: []string{"10", "2"}, TagTermIDs: []string{"3"}})
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(input.CategoryTermIDs, []string{"2", "10"}) {
		t.Fatalf("category ids = %#v", input.CategoryTermIDs)
	}
	page, err := NewPostTypeRegistry()
	if err != nil {
		t.Fatal(err)
	}
	definition, _ := page.Type(TypePage)
	if definitionSupportsAssignments(definition, nil, []string{"3"}) {
		t.Fatal("page taxonomy assignment accepted")
	}
}

func TestNormalizeCreateInputBoundsStoredContent(t *testing.T) {
	base := CreateInput{PostType: TypePost, Locale: "en", Visibility: VisibilityPublic, Title: "Bounded post", Slug: "bounded-post"}
	for name, input := range map[string]CreateInput{
		"excerpt": {
			PostType:   base.PostType,
			Locale:     base.Locale,
			Visibility: base.Visibility,
			Title:      base.Title,
			Slug:       base.Slug,
			Excerpt:    strings.Repeat("x", maxExcerptCharacters+1),
		},
		"body": {
			PostType:     base.PostType,
			Locale:       base.Locale,
			Visibility:   base.Visibility,
			Title:        base.Title,
			Slug:         base.Slug,
			BodyMarkdown: strings.Repeat("界", maxBodyCharacters+1),
		},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := normalizeCreateInput(input); !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("normalizeCreateInput error = %v, want ErrInvalidInput", err)
			}
		})
	}
}

func TestNormalizeCreateInputRequiresCanonicalContentTypeKey(t *testing.T) {
	for _, postType := range []string{TypePost, TypePage, "events.event"} {
		input, err := normalizeCreateInput(CreateInput{PostType: postType, Locale: "en", Visibility: VisibilityPublic, Title: "Title", Slug: "title"})
		if err != nil || input.PostType != postType {
			t.Fatalf("normalizeCreateInput(%q) = %#v, %v", postType, input, err)
		}
	}
	if _, err := normalizeCreateInput(CreateInput{PostType: "Bad Type", Locale: "en", Visibility: VisibilityPublic, Title: "Title", Slug: "title"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid post type key error = %v, want ErrInvalidInput", err)
	}
}

func TestNormalizeListInputBoundsSearchAndFilters(t *testing.T) {
	input, err := normalizeListInput(ListInput{PostType: " PAGE ", Status: " DRAFT ", Search: " query "})
	if err != nil {
		t.Fatal(err)
	}
	if input.PostType != TypePage || input.Status != StatusDraft || input.Search != "query" {
		t.Fatalf("normalized input = %#v", input)
	}
	for _, invalidInput := range []ListInput{
		{PostType: "bad type"},
		{PostType: TypePost, Status: "deleted"},
		{PostType: TypePost, Search: strings.Repeat("x", maxSearchCharacters+1)},
	} {
		if _, err := normalizeListInput(invalidInput); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("normalizeListInput(%#v) error = %v", invalidInput, err)
		}
	}
}

func TestNormalizeUpdateInputRequiresRevisionAndStatus(t *testing.T) {
	validRevision := revision(Post{ID: "9", UpdatedAt: time.Unix(100, 0)})
	input, err := normalizeUpdateInput(UpdateInput{Revision: validRevision, Locale: "en", Visibility: VisibilityPublic, Title: "Title", Slug: "title", Status: StatusPublished})
	if err != nil || input.Status != StatusPublished {
		t.Fatalf("normalizeUpdateInput = %#v, %v", input, err)
	}
	for _, candidate := range []UpdateInput{
		{Revision: "bad", Locale: "en", Visibility: VisibilityPublic, Title: "Title", Slug: "title", Status: StatusDraft},
		{Revision: validRevision, Locale: "en", Visibility: VisibilityPublic, Title: "Title", Slug: "title", Status: "deleted"},
	} {
		if _, err := normalizeUpdateInput(candidate); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("normalizeUpdateInput(%#v) error = %v", candidate, err)
		}
	}
}

func TestRevisionChangesWithStoredVersion(t *testing.T) {
	base := Post{ID: "4", UpdatedAt: time.Unix(100, 0)}
	if revision(base) == revision(Post{ID: "4", UpdatedAt: time.Unix(101, 0)}) {
		t.Fatal("revision did not change with updated_at")
	}
	if len(revision(base)) != 43 {
		t.Fatalf("revision length = %d, want 43", len(revision(base)))
	}
}

func TestCapabilityForTypeSeparatesPagesFromPosts(t *testing.T) {
	registry, err := NewPostTypeRegistry()
	if err != nil {
		t.Fatal(err)
	}
	page, _ := registry.Type(TypePage)
	post, _ := registry.Type(TypePost)
	if page.CapabilityKey != "core.pages" || post.CapabilityKey != "core.posts" {
		t.Fatal("content types did not map to their contextual capabilities")
	}
}

func TestValidPostID(t *testing.T) {
	for _, value := range []string{"", "0", "-1", "abc", "9223372036854775808"} {
		if validPostID(value) {
			t.Fatalf("validPostID(%q) = true", value)
		}
	}
	if !validPostID("42") {
		t.Fatal("validPostID(42) = false")
	}
}

func TestPermalinkPathUsesSiteStructureAndLanguagePrefix(t *testing.T) {
	published := time.Date(2026, time.August, 14, 10, 30, 5, 0, time.UTC)
	item := Post{
		ID: "42", PostType: TypePost, Locale: "bn", PrimaryLocale: "en", Slug: "sample-post",
		AuthorSlug: "site-editor", PrimaryCategorySlug: "news", PublishedAt: &published,
	}
	definition := corePostTypeDefinitions()[0]
	path, ok := permalinkPath(item, definition, "/%year%/%monthnum%/%category%/%postname%/", map[string]string{"bn": "bn"})
	if !ok || path != "/bn/2026/08/news/sample-post/" {
		t.Fatalf("permalinkPath = %q, %v", path, ok)
	}
}

func TestPermalinkPathSupportsPlainAndPackageRewriteRoutes(t *testing.T) {
	item := Post{ID: "42", Locale: "en", PrimaryLocale: "en", Slug: "sample"}
	path, ok := permalinkPath(item, PostTypeDefinition{}, "", nil)
	if !ok || path != "/?p=42" {
		t.Fatalf("plain permalinkPath = %q, %v", path, ok)
	}
	path, ok = permalinkPath(item, PostTypeDefinition{RewriteBase: "events"}, "/%postname%/", nil)
	if !ok || path != "/events/sample/" {
		t.Fatalf("rewrite permalinkPath = %q, %v", path, ok)
	}
}

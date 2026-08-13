package post

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func TestNormalizeCreateInputBoundsStoredContent(t *testing.T) {
	base := CreateInput{PostType: "article", Title: "Bounded post", Slug: "bounded-post"}
	for name, input := range map[string]CreateInput{
		"excerpt": {
			PostType: base.PostType,
			Title:    base.Title,
			Slug:     base.Slug,
			Excerpt:  strings.Repeat("x", maxExcerptCharacters+1),
		},
		"body": {
			PostType:     base.PostType,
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

func TestNormalizeCreateInputRequiresCanonicalContentType(t *testing.T) {
	for _, postType := range []string{TypePost, TypePage} {
		input, err := normalizeCreateInput(CreateInput{PostType: postType, Title: "Title", Slug: "title"})
		if err != nil || input.PostType != postType {
			t.Fatalf("normalizeCreateInput(%q) = %#v, %v", postType, input, err)
		}
	}
	if _, err := normalizeCreateInput(CreateInput{PostType: "article", Title: "Title", Slug: "title"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("legacy post type error = %v, want ErrInvalidInput", err)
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
		{PostType: "article"},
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
	input, err := normalizeUpdateInput(UpdateInput{Revision: validRevision, Title: "Title", Slug: "title", Status: StatusPublished})
	if err != nil || input.Status != StatusPublished {
		t.Fatalf("normalizeUpdateInput = %#v, %v", input, err)
	}
	for _, candidate := range []UpdateInput{
		{Revision: "bad", Title: "Title", Slug: "title", Status: StatusDraft},
		{Revision: validRevision, Title: "Title", Slug: "title", Status: "deleted"},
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
	if capabilityForType(TypePage) != "core.pages" || capabilityForType(TypePost) != "core.posts" {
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

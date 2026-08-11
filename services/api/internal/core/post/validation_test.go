package post

import (
	"errors"
	"strings"
	"testing"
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

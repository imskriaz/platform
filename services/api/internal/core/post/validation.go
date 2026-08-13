package post

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"
)

var (
	ErrConflict     = errors.New("post revision conflict")
	ErrForbidden    = errors.New("post action forbidden")
	ErrInvalidInput = errors.New("invalid post input")
	ErrNotFound     = errors.New("post not found")
	revisionPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
)

const (
	maxExcerptCharacters = 1000
	maxBodyCharacters    = 32768
	maxSearchCharacters  = 100
)

func normalizeCreateInput(input CreateInput) (CreateInput, error) {
	input.PostType = strings.ToLower(strings.TrimSpace(input.PostType))
	input.Title = strings.TrimSpace(input.Title)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.Excerpt = strings.TrimSpace(input.Excerpt)
	if input.PostType != TypePost && input.PostType != TypePage {
		return CreateInput{}, invalid("post_type must be post or page")
	}
	if err := validateContent(input.Title, input.Slug, input.Excerpt, input.BodyMarkdown); err != nil {
		return CreateInput{}, err
	}
	return input, nil
}

func normalizeUpdateInput(input UpdateInput) (UpdateInput, error) {
	input.Title = strings.TrimSpace(input.Title)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.Excerpt = strings.TrimSpace(input.Excerpt)
	input.Status = strings.ToLower(strings.TrimSpace(input.Status))
	if !revisionPattern.MatchString(input.Revision) {
		return UpdateInput{}, invalid("revision is invalid")
	}
	if input.Status != StatusDraft && input.Status != StatusPublished && input.Status != StatusArchived {
		return UpdateInput{}, invalid("status must be draft, published, or archived")
	}
	if err := validateContent(input.Title, input.Slug, input.Excerpt, input.BodyMarkdown); err != nil {
		return UpdateInput{}, err
	}
	return input, nil
}

func normalizeListInput(input ListInput) (ListInput, error) {
	input.PostType = strings.ToLower(strings.TrimSpace(input.PostType))
	input.Status = strings.ToLower(strings.TrimSpace(input.Status))
	input.Search = strings.TrimSpace(input.Search)
	if input.PostType != TypePost && input.PostType != TypePage {
		return ListInput{}, invalid("post_type must be post or page")
	}
	if input.Status != "" && input.Status != StatusDraft && input.Status != StatusPublished && input.Status != StatusArchived {
		return ListInput{}, invalid("status must be draft, published, or archived")
	}
	if utf8.RuneCountInString(input.Search) > maxSearchCharacters {
		return ListInput{}, invalid("search must contain at most 100 characters")
	}
	return input, nil
}

func validateContent(title, slug, excerpt, body string) error {
	if utf8.RuneCountInString(title) == 0 || utf8.RuneCountInString(title) > 300 {
		return invalid("title must contain 1 to 300 characters")
	}
	if !validKey(slug, 180) {
		return invalid("slug must use lowercase letters, numbers, and internal hyphens")
	}
	if utf8.RuneCountInString(excerpt) > maxExcerptCharacters {
		return invalid("excerpt must contain at most 1000 characters")
	}
	if utf8.RuneCountInString(body) > maxBodyCharacters {
		return invalid("body_markdown must contain at most 32768 characters")
	}
	return nil
}

func validKey(value string, maximum int) bool {
	if len(value) == 0 || len(value) > maximum || strings.Contains(value, "--") {
		return false
	}
	for index, character := range value {
		if (character >= 'a' && character <= 'z') ||
			(character >= '0' && character <= '9') ||
			(character == '-' && index > 0 && index < len(value)-1) {
			continue
		}
		return false
	}
	return true
}

func invalid(message string) error {
	return fmt.Errorf("%w: %s", ErrInvalidInput, message)
}

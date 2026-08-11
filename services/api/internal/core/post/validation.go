package post

import (
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

var ErrInvalidInput = errors.New("invalid post input")

const (
	maxExcerptCharacters = 1000
	maxBodyCharacters    = 32768
)

func normalizeCreateInput(input CreateInput) (CreateInput, error) {
	input.PostType = strings.ToLower(strings.TrimSpace(input.PostType))
	input.Title = strings.TrimSpace(input.Title)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.Excerpt = strings.TrimSpace(input.Excerpt)
	if input.PostType == "" {
		input.PostType = "article"
	}
	if !validKey(input.PostType, 60) {
		return CreateInput{}, invalid("post_type must use lowercase letters, numbers, and internal hyphens")
	}
	if utf8.RuneCountInString(input.Title) == 0 || utf8.RuneCountInString(input.Title) > 300 {
		return CreateInput{}, invalid("title must contain 1 to 300 characters")
	}
	if !validKey(input.Slug, 180) {
		return CreateInput{}, invalid("slug must use lowercase letters, numbers, and internal hyphens")
	}
	if utf8.RuneCountInString(input.Excerpt) > maxExcerptCharacters {
		return CreateInput{}, invalid("excerpt must contain at most 1000 characters")
	}
	if utf8.RuneCountInString(input.BodyMarkdown) > maxBodyCharacters {
		return CreateInput{}, invalid("body_markdown must contain at most 32768 characters")
	}
	return input, nil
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

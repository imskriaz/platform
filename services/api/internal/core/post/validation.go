package post

import (
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	ErrConflict     = errors.New("post revision conflict")
	ErrForbidden    = errors.New("post action forbidden")
	ErrInvalidInput = errors.New("invalid post input")
	ErrNotFound     = errors.New("post not found")
	revisionPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
	termIDPattern   = regexp.MustCompile(`^[1-9][0-9]*$`)
	localePattern   = regexp.MustCompile(`^[a-z]{2,3}(?:-[A-Z]{2})?$`)
)

const (
	maxExcerptCharacters = 1000
	maxBodyCharacters    = 32768
	maxSearchCharacters  = 100
)

const (
	VisibilityPublic  = "public"
	VisibilityPrivate = "private"
)

func normalizeCreateInput(input CreateInput) (CreateInput, error) {
	input.PostType = strings.ToLower(strings.TrimSpace(input.PostType))
	input.Locale = strings.TrimSpace(input.Locale)
	input.Title = strings.TrimSpace(input.Title)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.Excerpt = strings.TrimSpace(input.Excerpt)
	input.Visibility = strings.ToLower(strings.TrimSpace(input.Visibility))
	if !postTypeKeyPattern.MatchString(input.PostType) || len(input.PostType) > maxPostTypeKeyBytes {
		return CreateInput{}, invalid("post_type is invalid")
	}
	if !localePattern.MatchString(input.Locale) {
		return CreateInput{}, invalid("locale is invalid")
	}
	if input.Visibility != VisibilityPublic && input.Visibility != VisibilityPrivate {
		return CreateInput{}, invalid("visibility must be public or private")
	}
	if err := normalizeTranslationPostID(&input.TranslationPostID); err != nil {
		return CreateInput{}, err
	}
	if err := validateContent(input.Title, input.Slug, input.Excerpt, input.BodyMarkdown); err != nil {
		return CreateInput{}, err
	}
	var err error
	input.CategoryTermIDs, err = canonicalTermIDs(input.CategoryTermIDs)
	if err != nil {
		return CreateInput{}, err
	}
	input.TagTermIDs, err = canonicalTermIDs(input.TagTermIDs)
	if err != nil {
		return CreateInput{}, err
	}
	input.DistributionSiteIDs, err = canonicalPositiveIDs(input.DistributionSiteIDs, 100)
	if err != nil {
		return CreateInput{}, err
	}
	return input, nil
}

func normalizeUpdateInput(input UpdateInput) (UpdateInput, error) {
	input.Title = strings.TrimSpace(input.Title)
	input.Locale = strings.TrimSpace(input.Locale)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.Excerpt = strings.TrimSpace(input.Excerpt)
	input.Status = strings.ToLower(strings.TrimSpace(input.Status))
	input.Visibility = strings.ToLower(strings.TrimSpace(input.Visibility))
	if !revisionPattern.MatchString(input.Revision) {
		return UpdateInput{}, invalid("revision is invalid")
	}
	if !localePattern.MatchString(input.Locale) {
		return UpdateInput{}, invalid("locale is invalid")
	}
	if err := normalizeTranslationPostID(&input.TranslationPostID); err != nil {
		return UpdateInput{}, err
	}
	if input.Status != StatusDraft && input.Status != StatusPublished && input.Status != StatusArchived {
		return UpdateInput{}, invalid("status must be draft, published, or archived")
	}
	if input.Visibility != VisibilityPublic && input.Visibility != VisibilityPrivate {
		return UpdateInput{}, invalid("visibility must be public or private")
	}
	if input.PublishedAt != nil {
		value := input.PublishedAt.UTC()
		if value.Before(time.Unix(0, 0).UTC()) || value.After(time.Now().UTC().AddDate(10, 0, 0)) {
			return UpdateInput{}, invalid("published_at is outside the supported range")
		}
		input.PublishedAt = &value
	}
	if err := validateContent(input.Title, input.Slug, input.Excerpt, input.BodyMarkdown); err != nil {
		return UpdateInput{}, err
	}
	var err error
	input.CategoryTermIDs, err = canonicalTermIDs(input.CategoryTermIDs)
	if err != nil {
		return UpdateInput{}, err
	}
	input.TagTermIDs, err = canonicalTermIDs(input.TagTermIDs)
	if err != nil {
		return UpdateInput{}, err
	}
	input.ExpectedCategoryTermIDs, err = canonicalTermIDs(input.ExpectedCategoryTermIDs)
	if err != nil {
		return UpdateInput{}, err
	}
	input.ExpectedTagTermIDs, err = canonicalTermIDs(input.ExpectedTagTermIDs)
	if err != nil {
		return UpdateInput{}, err
	}
	input.DistributionSiteIDs, err = canonicalPositiveIDs(input.DistributionSiteIDs, 100)
	if err != nil {
		return UpdateInput{}, err
	}
	return input, nil
}

func normalizeTranslationPostID(value **string) error {
	if *value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(**value)
	if !termIDPattern.MatchString(trimmed) {
		return invalid("translation_post_id is invalid")
	}
	*value = &trimmed
	return nil
}

func canonicalTermIDs(values []string) ([]string, error) {
	return canonicalPositiveIDs(values, 100)
}

func canonicalPositiveIDs(values []string, maximum int) ([]string, error) {
	if len(values) > maximum {
		return nil, ErrInvalidInput
	}
	result := append([]string(nil), values...)
	seen := map[string]bool{}
	for index, value := range result {
		value = strings.TrimSpace(value)
		if !termIDPattern.MatchString(value) || seen[value] {
			return nil, ErrInvalidInput
		}
		seen[value] = true
		result[index] = value
	}
	sort.Slice(result, func(i, j int) bool {
		left, _ := strconv.ParseInt(result[i], 10, 64)
		right, _ := strconv.ParseInt(result[j], 10, 64)
		return left < right
	})
	return result, nil
}

func normalizeEditorOptionsInput(input EditorOptionsInput) (EditorOptionsInput, error) {
	input.PostType = strings.ToLower(strings.TrimSpace(input.PostType))
	input.Locale = strings.TrimSpace(input.Locale)
	input.Search = strings.TrimSpace(input.Search)
	input.ExcludePostID = strings.TrimSpace(input.ExcludePostID)
	if !postTypeKeyPattern.MatchString(input.PostType) || len(input.PostType) > maxPostTypeKeyBytes {
		return EditorOptionsInput{}, invalid("post_type is invalid")
	}
	if input.Locale != "" && !localePattern.MatchString(input.Locale) {
		return EditorOptionsInput{}, invalid("locale is invalid")
	}
	if utf8.RuneCountInString(input.Search) > maxSearchCharacters {
		return EditorOptionsInput{}, invalid("search must contain at most 100 characters")
	}
	if input.ExcludePostID != "" && !termIDPattern.MatchString(input.ExcludePostID) {
		return EditorOptionsInput{}, invalid("exclude_post_id is invalid")
	}
	if input.Limit <= 0 {
		input.Limit = 20
	}
	if input.Limit > 50 {
		input.Limit = 50
	}
	return input, nil
}

func normalizeListInput(input ListInput) (ListInput, error) {
	input.PostType = strings.ToLower(strings.TrimSpace(input.PostType))
	input.Status = strings.ToLower(strings.TrimSpace(input.Status))
	input.Search = strings.TrimSpace(input.Search)
	if !postTypeKeyPattern.MatchString(input.PostType) || len(input.PostType) > maxPostTypeKeyBytes {
		return ListInput{}, invalid("post_type is invalid")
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

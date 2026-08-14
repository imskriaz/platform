package taxonomy

import (
	"errors"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
)

var (
	ErrConflict     = errors.New("taxonomy revision conflict")
	ErrForbidden    = errors.New("taxonomy action forbidden")
	ErrInUse        = errors.New("taxonomy term has children")
	ErrInvalidInput = errors.New("invalid taxonomy input")
	ErrNotFound     = errors.New("taxonomy term not found")
	revisionPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
)

const maxAssignmentTerms = 100

func normalizeListInput(input ListInput) (ListInput, error) {
	input.Taxonomy = strings.ToLower(strings.TrimSpace(input.Taxonomy))
	input.Status = strings.ToLower(strings.TrimSpace(input.Status))
	input.Search = strings.TrimSpace(input.Search)
	if !validTaxonomy(input.Taxonomy) || input.Status != "" && input.Status != StatusActive && input.Status != StatusInactive || utf8.RuneCountInString(input.Search) > 100 {
		return ListInput{}, ErrInvalidInput
	}
	return input, nil
}

func normalizeCreateInput(input CreateInput) (CreateInput, error) {
	input.Taxonomy = strings.ToLower(strings.TrimSpace(input.Taxonomy))
	input.Name = strings.TrimSpace(input.Name)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.Description = strings.TrimSpace(input.Description)
	input.ParentTermID = normalizeOptionalID(input.ParentTermID)
	if !validTaxonomy(input.Taxonomy) || !validTermText(input.Name, input.Slug, input.Description) || input.SortOrder < 0 || input.SortOrder > 1_000_000 {
		return CreateInput{}, ErrInvalidInput
	}
	if input.Taxonomy == TaxonomyTag && input.ParentTermID != nil || input.ParentTermID != nil && !validID(*input.ParentTermID) {
		return CreateInput{}, ErrInvalidInput
	}
	return input, nil
}

func normalizeUpdateInput(input UpdateInput, taxonomy string) (UpdateInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.Description = strings.TrimSpace(input.Description)
	input.Status = strings.ToLower(strings.TrimSpace(input.Status))
	input.ParentTermID = normalizeOptionalID(input.ParentTermID)
	if !revisionPattern.MatchString(input.Revision) || !validTermText(input.Name, input.Slug, input.Description) || input.SortOrder < 0 || input.SortOrder > 1_000_000 || input.Status != StatusActive && input.Status != StatusInactive {
		return UpdateInput{}, ErrInvalidInput
	}
	if taxonomy == TaxonomyTag && input.ParentTermID != nil || input.ParentTermID != nil && !validID(*input.ParentTermID) {
		return UpdateInput{}, ErrInvalidInput
	}
	return input, nil
}

func normalizeAssignment(input ReplaceAssignmentInput) (ReplaceAssignmentInput, error) {
	input.Taxonomy = strings.ToLower(strings.TrimSpace(input.Taxonomy))
	if !validTaxonomy(input.Taxonomy) || len(input.TermIDs) > maxAssignmentTerms || len(input.ExpectedTermIDs) > maxAssignmentTerms {
		return ReplaceAssignmentInput{}, ErrInvalidInput
	}
	var err error
	input.TermIDs, err = canonicalIDs(input.TermIDs)
	if err != nil {
		return ReplaceAssignmentInput{}, err
	}
	input.ExpectedTermIDs, err = canonicalIDs(input.ExpectedTermIDs)
	if err != nil {
		return ReplaceAssignmentInput{}, err
	}
	return input, nil
}

func canonicalIDs(values []string) ([]string, error) {
	result := append([]string(nil), values...)
	seen := make(map[string]bool, len(result))
	for index := range result {
		result[index] = strings.TrimSpace(result[index])
		if !validID(result[index]) || seen[result[index]] {
			return nil, ErrInvalidInput
		}
		seen[result[index]] = true
	}
	sort.Slice(result, func(i, j int) bool {
		left, _ := strconv.ParseInt(result[i], 10, 64)
		right, _ := strconv.ParseInt(result[j], 10, 64)
		return left < right
	})
	return result, nil
}

func numericIDs(values []string) []int64 {
	result := make([]int64, len(values))
	for index, value := range values {
		result[index], _ = strconv.ParseInt(value, 10, 64)
	}
	return result
}

func normalizeOptionalID(value *string) *string {
	if value == nil || strings.TrimSpace(*value) == "" {
		return nil
	}
	normalized := strings.TrimSpace(*value)
	return &normalized
}

func validTaxonomy(value string) bool { return value == TaxonomyCategory || value == TaxonomyTag }

func validTermText(name, slug, description string) bool {
	return utf8.RuneCountInString(name) >= 1 && utf8.RuneCountInString(name) <= 160 &&
		validSlug(slug) && utf8.RuneCountInString(description) <= 4000
}

func validSlug(value string) bool {
	if len(value) == 0 || len(value) > 120 || strings.Contains(value, "--") {
		return false
	}
	for index, character := range value {
		if character >= 'a' && character <= 'z' || character >= '0' && character <= '9' || character == '-' && index > 0 && index < len(value)-1 {
			continue
		}
		return false
	}
	return true
}

func validID(value string) bool {
	id, err := strconv.ParseInt(value, 10, 64)
	return err == nil && id > 0
}

func equalIDs(left, right []string) bool {
	if len(left) != len(right) {
		return false
	}
	for index := range left {
		if left[index] != right[index] {
			return false
		}
	}
	return true
}

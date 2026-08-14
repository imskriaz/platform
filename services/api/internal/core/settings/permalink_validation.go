package settings

import (
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	maxPermalinkStructureLength = 240
	maxPermalinkBaseLength      = 80
)

var (
	ErrRevisionConflict = errors.New("settings revision conflict")

	permalinkRevisionPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
	permalinkBasePattern     = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	permalinkTokenPattern    = regexp.MustCompile(`%[A-Za-z0-9_]+%`)
	permalinkLiteralPattern  = regexp.MustCompile(`^[A-Za-z0-9._~/-]*$`)
	permalinkRepeatedSlash   = regexp.MustCompile(`/+`)

	permalinkTokens = map[string]struct{}{
		"%year%":     {},
		"%monthnum%": {},
		"%day%":      {},
		"%hour%":     {},
		"%minute%":   {},
		"%second%":   {},
		"%post_id%":  {},
		"%postname%": {},
		"%category%": {},
		"%author%":   {},
	}
)

func NormalizeSitePermalinkSettings(input UpdateSitePermalinkSettings) (UpdateSitePermalinkSettings, error) {
	structure, err := normalizePermalinkStructure(input.Structure)
	if err != nil {
		return UpdateSitePermalinkSettings{}, err
	}
	categoryBase, err := normalizePermalinkBase(input.CategoryBase)
	if err != nil {
		return UpdateSitePermalinkSettings{}, err
	}
	tagBase, err := normalizePermalinkBase(input.TagBase)
	if err != nil {
		return UpdateSitePermalinkSettings{}, err
	}
	revision := strings.TrimSpace(input.Revision)
	if !permalinkRevisionPattern.MatchString(revision) {
		return UpdateSitePermalinkSettings{}, ErrInvalidInput
	}
	return UpdateSitePermalinkSettings{
		Structure:    structure,
		CategoryBase: categoryBase,
		TagBase:      tagBase,
		Revision:     revision,
	}, nil
}

func normalizePermalinkStructure(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "", nil
	}
	if !utf8.ValidString(value) || utf8.RuneCountInString(value) > maxPermalinkStructureLength {
		return "", ErrInvalidInput
	}
	if strings.ContainsAny(value, "?#\\\x00\r\n\t ") {
		return "", ErrInvalidInput
	}

	tokens := permalinkTokenPattern.FindAllStringIndex(value, -1)
	seen := make(map[string]struct{}, len(tokens))
	hasIdentity := false
	position := 0
	for _, bounds := range tokens {
		literal := value[position:bounds[0]]
		if strings.Contains(literal, "%") || !permalinkLiteralPattern.MatchString(literal) {
			return "", ErrInvalidInput
		}
		token := value[bounds[0]:bounds[1]]
		if _, allowed := permalinkTokens[token]; !allowed {
			return "", ErrInvalidInput
		}
		if _, repeated := seen[token]; repeated {
			return "", ErrInvalidInput
		}
		seen[token] = struct{}{}
		hasIdentity = hasIdentity || token == "%post_id%" || token == "%postname%"
		position = bounds[1]
	}
	tail := value[position:]
	if strings.Contains(tail, "%") || !permalinkLiteralPattern.MatchString(tail) || !hasIdentity {
		return "", ErrInvalidInput
	}

	value = permalinkRepeatedSlash.ReplaceAllString(value, "/")
	value = "/" + strings.Trim(value, "/") + "/"
	for _, segment := range strings.Split(strings.Trim(value, "/"), "/") {
		if segment == "" || segment == "." || segment == ".." {
			return "", ErrInvalidInput
		}
	}
	if utf8.RuneCountInString(value) > maxPermalinkStructureLength {
		return "", ErrInvalidInput
	}
	return value, nil
}

func normalizePermalinkBase(value string) (string, error) {
	value = strings.ToLower(strings.Trim(strings.TrimSpace(value), "/"))
	if value == "" {
		return "", nil
	}
	if !utf8.ValidString(value) || utf8.RuneCountInString(value) > maxPermalinkBaseLength ||
		!permalinkBasePattern.MatchString(value) {
		return "", ErrInvalidInput
	}
	return value, nil
}

func permalinkSettingsRevision(value SitePermalinkSettings) string {
	hash := sha256.New()
	_, _ = hash.Write([]byte("site-permalink-settings-v1\x00"))
	for _, field := range []string{value.Structure, value.CategoryBase, value.TagBase} {
		_, _ = hash.Write([]byte(strconv.Itoa(len(field))))
		_, _ = hash.Write([]byte{':'})
		_, _ = hash.Write([]byte(field))
		_, _ = hash.Write([]byte{'\n'})
	}
	return base64.RawURLEncoding.EncodeToString(hash.Sum(nil))
}

func samePermalinkSettings(current SitePermalinkSettings, input UpdateSitePermalinkSettings) bool {
	return current.Structure == input.Structure &&
		current.CategoryBase == input.CategoryBase &&
		current.TagBase == input.TagBase
}

func validatePermalinkUpdate(current SitePermalinkSettings, input UpdateSitePermalinkSettings) error {
	// A retry after a successful write returns the current representation even
	// when it carries the pre-write revision.
	if samePermalinkSettings(current, input) {
		return nil
	}
	if current.Revision != input.Revision {
		return ErrRevisionConflict
	}
	return nil
}

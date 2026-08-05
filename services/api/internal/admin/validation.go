package admin

import (
	"bytes"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
)

var slugPattern = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

const (
	defaultPageLimit = 25
	maxPageLimit     = 100
	maxConfigBytes   = 64 * 1024
)

func normalizePage(input ListInput) ListInput {
	if input.Limit <= 0 {
		input.Limit = defaultPageLimit
	}
	if input.Limit > maxPageLimit {
		input.Limit = maxPageLimit
	}
	if input.Offset < 0 {
		input.Offset = 0
	}
	return input
}

func validateTenantScope(tenant tenancy.TenantContext) error {
	if !tenant.Valid() {
		return fmt.Errorf("%w: valid Network and Site context is required", ErrInvalidScope)
	}
	switch tenant.Scope {
	case "network", "site", "platform":
		return nil
	default:
		return fmt.Errorf("%w: unsupported scope %q", ErrInvalidScope, tenant.Scope)
	}
}

func ValidateCreateContent(input CreateContentInput) error {
	input.Title = strings.TrimSpace(input.Title)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	if input.TypeDefID == "" {
		return fmt.Errorf("%w: type_def_id is required", ErrInvalidInput)
	}
	if input.Title == "" || len([]rune(input.Title)) > 300 {
		return fmt.Errorf("%w: title must contain 1 to 300 characters", ErrInvalidInput)
	}
	if len(input.Slug) > 200 || !slugPattern.MatchString(input.Slug) {
		return fmt.Errorf("%w: slug must be lowercase words separated by hyphens", ErrInvalidInput)
	}
	return nil
}

func ValidateContentTransition(from, to string, publishAt *time.Time, now time.Time) error {
	from = strings.TrimSpace(from)
	to = strings.TrimSpace(to)
	if from == to {
		return ErrNoStateChange
	}
	allowed := map[string]map[string]bool{
		"draft":          {"pending_review": true, "scheduled": true, "published": true, "trash": true},
		"pending_review": {"draft": true, "scheduled": true, "published": true, "trash": true},
		"scheduled":      {"draft": true, "published": true, "trash": true},
		"published":      {"draft": true, "archived": true, "trash": true},
		"archived":       {"draft": true, "published": true, "trash": true},
		"trash":          {"draft": true, "archived": true},
	}
	if !allowed[from][to] {
		return fmt.Errorf("%w: %s to %s", ErrInvalidTransition, from, to)
	}
	if to == "scheduled" && (publishAt == nil || !publishAt.After(now)) {
		return fmt.Errorf("%w: scheduled content requires a future publish_at", ErrInvalidInput)
	}
	return nil
}

func ValidateModuleTransition(from, to string) error {
	if from == to {
		return ErrNoStateChange
	}
	allowed := map[string]map[string]bool{
		"disabled": {"enabled": true},
		"enabled":  {"disabled": true},
		"failed":   {"disabled": true},
	}
	if !allowed[from][to] {
		return fmt.Errorf("%w: module %s to %s", ErrInvalidTransition, from, to)
	}
	return nil
}

func validateModuleConfig(raw json.RawMessage) (json.RawMessage, error) {
	if len(bytes.TrimSpace(raw)) == 0 {
		return json.RawMessage(`{}`), nil
	}
	if len(raw) > maxConfigBytes {
		return nil, fmt.Errorf("%w: module configuration exceeds %d bytes", ErrInvalidInput, maxConfigBytes)
	}
	var value map[string]any
	if err := json.Unmarshal(raw, &value); err != nil || value == nil {
		return nil, fmt.Errorf("%w: module configuration must be a JSON object", ErrInvalidInput)
	}
	return raw, nil
}

func moduleTargetSiteID(tenant tenancy.TenantContext) (*string, error) {
	switch tenant.Scope {
	case "network":
		return nil, nil
	case "site":
		value := tenant.SiteID
		return &value, nil
	default:
		return nil, fmt.Errorf("%w: modules can be managed only at Network or Site scope", ErrInvalidScope)
	}
}

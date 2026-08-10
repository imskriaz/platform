package admin

import (
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
)

func TestValidateCreateContent(t *testing.T) {
	valid := CreateContentInput{TypeDefID: "7", Title: "A useful alumni update", Slug: "useful-alumni-update"}
	if err := ValidateCreateContent(valid); err != nil {
		t.Fatalf("valid input rejected: %v", err)
	}

	tests := []CreateContentInput{
		{Title: "Missing type", Slug: "missing-type"},
		{TypeDefID: "7", Slug: "missing-title"},
		{TypeDefID: "7", Title: "Bad slug", Slug: "Bad Slug"},
		{TypeDefID: "7", Title: "Bad slug", Slug: "path/to-content"},
	}
	for _, input := range tests {
		if err := ValidateCreateContent(input); !errors.Is(err, ErrInvalidInput) {
			t.Errorf("ValidateCreateContent(%+v) error = %v, want ErrInvalidInput", input, err)
		}
	}
}

func TestValidateContentTransition(t *testing.T) {
	now := time.Date(2026, time.August, 5, 12, 0, 0, 0, time.UTC)
	future := now.Add(time.Hour)
	past := now.Add(-time.Hour)

	tests := []struct {
		name      string
		from      string
		to        string
		publishAt *time.Time
		want      error
	}{
		{name: "draft to review", from: "draft", to: "pending_review"},
		{name: "review to published", from: "pending_review", to: "published"},
		{name: "future schedule", from: "draft", to: "scheduled", publishAt: &future},
		{name: "schedule missing time", from: "draft", to: "scheduled", want: ErrInvalidInput},
		{name: "schedule past time", from: "draft", to: "scheduled", publishAt: &past, want: ErrInvalidInput},
		{name: "published cannot review", from: "published", to: "pending_review", want: ErrInvalidTransition},
		{name: "no state change", from: "draft", to: "draft", want: ErrNoStateChange},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := ValidateContentTransition(test.from, test.to, test.publishAt, now)
			if test.want == nil && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if test.want != nil && !errors.Is(err, test.want) {
				t.Fatalf("error = %v, want %v", err, test.want)
			}
		})
	}
}

func TestValidateModuleTransition(t *testing.T) {
	if err := ValidateModuleTransition("disabled", "enabled"); err != nil {
		t.Fatalf("enable rejected: %v", err)
	}
	if err := ValidateModuleTransition("enabled", "disabled"); err != nil {
		t.Fatalf("disable rejected: %v", err)
	}
	if err := ValidateModuleTransition("failed", "enabled"); !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("failed to enabled error = %v, want ErrInvalidTransition", err)
	}
	if err := ValidateModuleTransition("enabled", "enabled"); !errors.Is(err, ErrNoStateChange) {
		t.Fatalf("same state error = %v, want ErrNoStateChange", err)
	}
}

func TestValidateModuleConfig(t *testing.T) {
	config, err := validateModuleConfig(nil)
	if err != nil || string(config) != "{}" {
		t.Fatalf("empty config = %q, %v", config, err)
	}
	if _, err := validateModuleConfig(json.RawMessage(`{"theme":"teal"}`)); err != nil {
		t.Fatalf("object config rejected: %v", err)
	}
	if _, err := validateModuleConfig(json.RawMessage(`["not","an","object"]`)); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("array config error = %v, want ErrInvalidInput", err)
	}
	if _, err := validateModuleConfig(json.RawMessage(`{"broken"`)); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid JSON error = %v, want ErrInvalidInput", err)
	}
}

func TestModuleTargetSiteID(t *testing.T) {
	tenant := tenancy.TenantContext{NetworkID: "9", SiteID: "12", Domain: "site.test", PathPrefix: "/"}
	tenant.Scope = "network"
	value, err := moduleTargetSiteID(tenant)
	if err != nil || value != nil {
		t.Fatalf("Network target = %v, %v; want nil, nil", value, err)
	}
	tenant.Scope = "site"
	value, err = moduleTargetSiteID(tenant)
	if err != nil || value == nil || *value != "12" {
		t.Fatalf("Site target = %v, %v; want 12, nil", value, err)
	}
	tenant.Scope = "platform"
	if _, err := moduleTargetSiteID(tenant); !errors.Is(err, ErrInvalidScope) {
		t.Fatalf("Platform module target error = %v, want ErrInvalidScope", err)
	}
}

func TestValidateTenantScopeFailsClosed(t *testing.T) {
	valid := tenancy.TenantContext{NetworkID: "9", SiteID: "12", Domain: "site.test", PathPrefix: "/", Scope: "site"}
	if err := validateTenantScope(valid); err != nil {
		t.Fatalf("valid tenant rejected: %v", err)
	}
	missingSite := valid
	missingSite.SiteID = ""
	if err := validateTenantScope(missingSite); !errors.Is(err, ErrInvalidScope) {
		t.Fatalf("missing Site error = %v, want ErrInvalidScope", err)
	}
	unknownScope := valid
	unknownScope.Scope = "root"
	if err := validateTenantScope(unknownScope); !errors.Is(err, ErrInvalidScope) {
		t.Fatalf("unknown scope error = %v, want ErrInvalidScope", err)
	}
}

func TestParseSiteAddressSupportsDomainSubdomainAndSubdirectory(t *testing.T) {
	tests := map[string]siteAddress{
		"school.example.com":            {Hostname: "school.example.com", Path: "/"},
		"https://example.org":           {Hostname: "example.org", Path: "/"},
		"example.org/schools/alumni/":   {Hostname: "example.org", Path: "/schools/alumni"},
		"https://BÜCHER.example/alumni": {Hostname: "xn--bcher-kva.example", Path: "/alumni"},
	}
	for input, want := range tests {
		got, err := parseSiteAddress(input)
		if err != nil || got != want {
			t.Errorf("parseSiteAddress(%q) = %+v, %v; want %+v", input, got, err, want)
		}
	}
	for _, input := range []string{"", "ftp://example.org", "https://user@example.org", "example.org:8443", "invalid"} {
		if _, err := parseSiteAddress(input); !errors.Is(err, ErrInvalidInput) {
			t.Errorf("parseSiteAddress(%q) error = %v, want ErrInvalidInput", input, err)
		}
	}
}

func TestNormalizePage(t *testing.T) {
	if got := normalizePage(ListInput{Limit: -1, Offset: -4}); got.Limit != defaultPageLimit || got.Offset != 0 {
		t.Fatalf("default page = %+v", got)
	}
	if got := normalizePage(ListInput{Limit: 999, Offset: 20}); got.Limit != maxPageLimit || got.Offset != 20 {
		t.Fatalf("capped page = %+v", got)
	}
}

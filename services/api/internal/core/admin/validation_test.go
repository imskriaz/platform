package admin

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestNormalizeCreateNetworkUsesNameAsCanonicalLabel(t *testing.T) {
	input, err := normalizeCreateNetwork(CreateNetwork{
		Name: "  Alumni Network  ",
	})
	if err != nil {
		t.Fatalf("normalize Network: %v", err)
	}
	if input.Name != "Alumni Network" {
		t.Fatalf("name = %q, want %q", input.Name, "Alumni Network")
	}
	if input.DefaultLocale != "en" || input.DefaultTimezone != "UTC" {
		t.Fatalf(
			"defaults = locale %q timezone %q, want en and UTC",
			input.DefaultLocale,
			input.DefaultTimezone,
		)
	}
}

func TestNormalizeCreateSiteUsesCanonicalURL(t *testing.T) {
	input, err := normalizeCreateSite(CreateSite{
		NetworkID: "1",
		Name:      "  Member Area  ",
		URL:       "MEMBERS.EXAMPLE.COM/community/",
	})
	if err != nil {
		t.Fatalf("normalize Site: %v", err)
	}
	if input.Name != "Member Area" {
		t.Fatalf("name = %q, want %q", input.Name, "Member Area")
	}
	if input.URL != "https://members.example.com/community" {
		t.Fatalf("URL = %q, want canonical Site URL", input.URL)
	}
	if input.DefaultLocale != "en" {
		t.Fatalf("default locale = %q, want en", input.DefaultLocale)
	}
}

func TestNetworkAndSiteContractsExposeOnlyCanonicalURLAddress(t *testing.T) {
	values := []any{
		Network{ID: "1", Name: "Network"},
		Site{ID: "11", NetworkID: "1", Name: "Site", URL: "https://example.com"},
		CreateNetwork{Name: "Network"},
		CreateSite{NetworkID: "1", Name: "Site", URL: "https://example.com"},
		UpdateSite{Name: "Site", URL: "https://example.com"},
	}
	for _, value := range values {
		encoded, err := json.Marshal(value)
		if err != nil {
			t.Fatalf("marshal %T: %v", value, err)
		}
		for _, removed := range []string{`"slug"`, `"hostname"`, `"path_prefix"`} {
			if strings.Contains(string(encoded), removed) {
				t.Fatalf("%T exposes removed %s field: %s", value, removed, encoded)
			}
		}
	}
}

func TestUpdateSiteContractKeepsNetworkOwnershipImmutable(t *testing.T) {
	encoded, err := json.Marshal(UpdateSite{Name: "Site", URL: "https://example.com"})
	if err != nil {
		t.Fatalf("marshal UpdateSite: %v", err)
	}
	if strings.Contains(string(encoded), `"network_id"`) {
		t.Fatalf("UpdateSite exposes immutable Network ownership: %s", encoded)
	}
}

func TestSiteValidationRejectsUnsafeURLsAndOversizedLocales(t *testing.T) {
	for _, siteURL := range []string{
		"https://example.com/../admin",
		`https://example.com/bad\path`,
		"https://example.com/encoded%2fpath",
		"https://example.com/control\x00path",
		"http://public.example.com",
		"https://example.com:65536",
	} {
		input := CreateSite{NetworkID: "1", Name: "Site", URL: siteURL}
		if _, err := normalizeCreateSite(input); err == nil {
			t.Fatalf("normalizeCreateSite accepted URL %q", siteURL)
		}
	}
	input := CreateNetwork{Name: "Network", DefaultLocale: strings.Repeat("x", 21)}
	if _, err := normalizeCreateNetwork(input); err == nil {
		t.Fatal("normalizeCreateNetwork accepted an oversized locale")
	}
}

func TestNormalizeListInputTruncatesSearchAtRuneBoundary(t *testing.T) {
	input := normalizeListInput(ListInput{Search: strings.Repeat("界", 101) + `%_\`, NetworkID: " 42 "})
	if len([]rune(input.Search)) != 100 {
		t.Fatalf("search contains %d runes, want 100", len([]rune(input.Search)))
	}
	if !json.Valid([]byte(`{"search":"` + input.Search + `"}`)) {
		t.Fatal("search truncation produced invalid UTF-8")
	}
	if input.NetworkID != "42" {
		t.Fatalf("network ID = %q, want 42", input.NetworkID)
	}
}

func TestNormalizeListInputEscapesLikeWildcards(t *testing.T) {
	input := normalizeListInput(ListInput{Search: `%_\`})
	if input.Search != `\%\_\\` {
		t.Fatalf("search = %q, want escaped literal wildcards", input.Search)
	}
}

func TestSiteValidationNormalizesLocalIPv6URLAndPort(t *testing.T) {
	input := CreateSite{NetworkID: "1", Name: "Site", URL: "[FD00::1]:30/community/"}
	normalized, err := normalizeCreateSite(input)
	if err != nil {
		t.Fatalf("normalizeCreateSite rejected IPv6 Site URL: %v", err)
	}
	if normalized.URL != "http://[fd00::1]:30/community" {
		t.Fatalf("URL = %q, want canonical IPv6 Site URL", normalized.URL)
	}
}

func TestPlatformURLReferencesSiteByCanonicalURL(t *testing.T) {
	if !platformURLReferencesSite("https://new.alumnicommons.com", "https://new.alumnicommons.com") {
		t.Fatal("root Platform URL did not reference its Site")
	}
	for _, candidate := range [][2]string{
		{"https://new.alumnicommons.com", "https://myn.alumnicommons.com"},
		{"https://new.alumnicommons.com", "https://new.alumnicommons.com/community"},
		{"", "https://new.alumnicommons.com"},
	} {
		if platformURLReferencesSite(candidate[0], candidate[1]) {
			t.Fatalf("%q unexpectedly referenced %q", candidate[0], candidate[1])
		}
	}
}

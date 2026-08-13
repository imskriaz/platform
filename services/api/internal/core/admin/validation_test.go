package admin

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestNormalizeCreateNetworkUsesNameAsCanonicalLabel(t *testing.T) {
	input, err := normalizeCreateNetwork(CreateNetwork{
		Name: "  Alumni Network  ", RootSite: validSiteConfiguration("https://root.example.com"),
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
	configuration := validSiteConfiguration("MEMBERS.EXAMPLE.COM/community/")
	configuration.Name = "  Member Area  "
	input, err := normalizeCreateSite(CreateSite{
		NetworkID:         "1",
		SiteConfiguration: configuration,
		Status:            "active",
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
	if input.Locale != "en" {
		t.Fatalf("locale = %q, want en", input.Locale)
	}
}

func TestNormalizeCreateNetworkSiteUsesTrustedNetwork(t *testing.T) {
	configuration := validSiteConfiguration("community.example.com/portal/")
	configuration.Name = "  Community  "
	input, err := normalizeCreateNetworkSite("42", CreateNetworkSite{
		SiteConfiguration: configuration,
		Status:            "active",
	})
	if err != nil {
		t.Fatalf("normalize current-Network Site: %v", err)
	}
	if input.NetworkID != "42" {
		t.Fatalf("Network ID = %q, want host-resolved 42", input.NetworkID)
	}
	if input.Name != "Community" || input.URL != "https://community.example.com/portal" {
		t.Fatalf("normalized Site = %+v", input)
	}
	if input.Locale != "en" {
		t.Fatalf("locale = %q, want en", input.Locale)
	}
}

func TestNetworkAndSiteContractsExposeOnlyCanonicalURLAddress(t *testing.T) {
	values := []any{
		Network{ID: "1", Name: "Network"},
		Site{ID: "11", NetworkID: "1", Name: "Site", URL: "https://example.com"},
		CreateNetwork{Name: "Network", RootSite: validSiteConfiguration("https://root.example.com")},
		CreateSite{NetworkID: "1", SiteConfiguration: validSiteConfiguration("https://example.com")},
		CreateNetworkSite{SiteConfiguration: validSiteConfiguration("https://example.com")},
		UpdateSite{SiteConfiguration: validSiteConfiguration("https://example.com")},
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

func TestCreateNetworkSiteContractDoesNotExposeNetworkSelection(t *testing.T) {
	encoded, err := json.Marshal(CreateNetworkSite{SiteConfiguration: validSiteConfiguration("https://example.com")})
	if err != nil {
		t.Fatalf("marshal CreateNetworkSite: %v", err)
	}
	if strings.Contains(string(encoded), `"network_id"`) {
		t.Fatalf("current-Network Site input exposes Network selection: %s", encoded)
	}
}

func TestUpdateSiteContractKeepsNetworkOwnershipImmutable(t *testing.T) {
	encoded, err := json.Marshal(UpdateSite{SiteConfiguration: validSiteConfiguration("https://example.com")})
	if err != nil {
		t.Fatalf("marshal UpdateSite: %v", err)
	}
	if strings.Contains(string(encoded), `"network_id"`) {
		t.Fatalf("UpdateSite exposes immutable Network ownership: %s", encoded)
	}
}

func TestUpdateNetworkSiteContractKeepsNetworkOwnershipImmutable(t *testing.T) {
	encoded, err := json.Marshal(UpdateNetworkSite{SiteConfiguration: validSiteConfiguration("https://example.com")})
	if err != nil {
		t.Fatalf("marshal UpdateNetworkSite: %v", err)
	}
	for _, protected := range []string{`"network_id"`, `"primary"`} {
		if strings.Contains(string(encoded), protected) {
			t.Fatalf("current-Network Site input exposes protected fact %s: %s", protected, encoded)
		}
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
		input := CreateSite{NetworkID: "1", SiteConfiguration: validSiteConfiguration(siteURL), Status: "active"}
		if _, err := normalizeCreateSite(input); err == nil {
			t.Fatalf("normalizeCreateSite accepted URL %q", siteURL)
		}
	}
	input := CreateNetwork{Name: "Network", DefaultLocale: strings.Repeat("x", 21), RootSite: validSiteConfiguration("https://root.example.com")}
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
	input := CreateSite{NetworkID: "1", SiteConfiguration: validSiteConfiguration("[FD00::1]:30/community/"), Status: "active"}
	normalized, err := normalizeCreateSite(input)
	if err != nil {
		t.Fatalf("normalizeCreateSite rejected IPv6 Site URL: %v", err)
	}
	if normalized.URL != "http://[fd00::1]:30/community" {
		t.Fatalf("URL = %q, want canonical IPv6 Site URL", normalized.URL)
	}
}

func TestSiteValidationNormalizesAndBoundsURLAliases(t *testing.T) {
	configuration := validSiteConfiguration("https://example.com/community")
	configuration.URLAliases = []string{"ALIAS.EXAMPLE.COM/community/", "https://other.example.com"}
	normalized, err := normalizeCreateSite(CreateSite{
		NetworkID: "1", SiteConfiguration: configuration, Status: "active",
	})
	if err != nil {
		t.Fatalf("normalizeCreateSite rejected valid aliases: %v", err)
	}
	if normalized.URLAliases[0] != "https://alias.example.com/community" {
		t.Fatalf("first alias = %q, want canonical alias", normalized.URLAliases[0])
	}

	for name, aliases := range map[string][]string{
		"canonical URL": {"https://example.com/community"},
		"duplicate":     {"https://alias.example.com", "ALIAS.EXAMPLE.COM/"},
		"unsafe":        {"http://public.example.com"},
	} {
		configuration := validSiteConfiguration("https://example.com/community")
		configuration.URLAliases = aliases
		if _, err := normalizeCreateSite(CreateSite{
			NetworkID: "1", SiteConfiguration: configuration, Status: "active",
		}); err == nil {
			t.Fatalf("normalizeCreateSite accepted %s aliases: %v", name, aliases)
		}
	}

	configuration = validSiteConfiguration("https://example.com/community")
	configuration.URLAliases = make([]string, 21)
	for index := range configuration.URLAliases {
		configuration.URLAliases[index] = "https://alias" + string(rune('a'+index)) + ".example.com"
	}
	if _, err := normalizeCreateSite(CreateSite{
		NetworkID: "1", SiteConfiguration: configuration, Status: "active",
	}); err == nil {
		t.Fatal("normalizeCreateSite accepted more than 20 aliases")
	}
}

func validSiteConfiguration(url string) SiteConfiguration {
	return SiteConfiguration{
		Name: "Site", URL: url, URLAliases: []string{}, Locale: "en",
		Timezone: "UTC", DateFormat: "Y-m-d",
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

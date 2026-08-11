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

func TestNormalizeCreateSiteUsesHostnameAndPathAddress(t *testing.T) {
	input, err := normalizeCreateSite(CreateSite{
		NetworkID:  "1",
		Name:       "  Member Area  ",
		Hostname:   "MEMBERS.EXAMPLE.COM.",
		PathPrefix: "/community/",
	})
	if err != nil {
		t.Fatalf("normalize Site: %v", err)
	}
	if input.Name != "Member Area" {
		t.Fatalf("name = %q, want %q", input.Name, "Member Area")
	}
	if input.Hostname != "members.example.com" || input.PathPrefix != "/community" {
		t.Fatalf(
			"address = %s%s, want members.example.com/community",
			input.Hostname,
			input.PathPrefix,
		)
	}
	if input.DefaultLocale != "en" {
		t.Fatalf("default locale = %q, want en", input.DefaultLocale)
	}
}

func TestNetworkAndSiteContractsDoNotExposeSlug(t *testing.T) {
	values := []any{
		Network{ID: "1", Name: "Network"},
		Site{ID: "11", NetworkID: "1", Name: "Site", Hostname: "example.com", PathPrefix: "/"},
		CreateNetwork{Name: "Network"},
		CreateSite{NetworkID: "1", Name: "Site", Hostname: "example.com", PathPrefix: "/"},
		UpdateSite{NetworkID: "1", Name: "Site", Hostname: "example.com", PathPrefix: "/"},
	}
	for _, value := range values {
		encoded, err := json.Marshal(value)
		if err != nil {
			t.Fatalf("marshal %T: %v", value, err)
		}
		if strings.Contains(string(encoded), `"slug"`) {
			t.Fatalf("%T exposes removed slug field: %s", value, encoded)
		}
	}
}

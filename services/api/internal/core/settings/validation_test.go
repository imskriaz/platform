package settings

import (
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

func TestNormalizePlatformURL(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name    string
		input   string
		want    string
		wantErr bool
	}{
		{name: "production", input: "https://new.AlumniCommons.com/", want: "https://new.alumnicommons.com"},
		{name: "default HTTPS port", input: "https://new.alumnicommons.com:443", want: "https://new.alumnicommons.com"},
		{name: "localhost HTTP", input: "http://localhost:3000/", want: "http://localhost:3000"},
		{name: "localhost subdomain HTTP", input: "http://site11.localhost:3000", want: "http://site11.localhost:3000"},
		{name: "public HTTP", input: "http://new.alumnicommons.com", wantErr: true},
		{name: "path", input: "https://new.alumnicommons.com/admin", wantErr: true},
		{name: "query", input: "https://new.alumnicommons.com?next=/admin", wantErr: true},
		{name: "fragment", input: "https://new.alumnicommons.com/#admin", wantErr: true},
		{name: "credentials", input: "https://admin:secret@new.alumnicommons.com", wantErr: true},
		{name: "public scheme inference", input: "new.alumnicommons.com", want: "https://new.alumnicommons.com"},
		{name: "zero port", input: "https://new.alumnicommons.com:0", wantErr: true},
		{name: "empty", input: "", wantErr: true},
		{name: "scheme inference", input: "localhost:30", want: "http://localhost:30"},
		{name: "too long", input: "https://" + strings.Repeat("a", tenancy.MaxSiteURLLength), wantErr: true},
	}
	for _, test := range tests {
		test := test
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			got, err := NormalizePlatformURL(test.input)
			if (err != nil) != test.wantErr {
				t.Fatalf("NormalizePlatformURL(%q) error = %v, wantErr %v", test.input, err, test.wantErr)
			}
			if got != test.want {
				t.Fatalf("NormalizePlatformURL(%q) = %q, want %q", test.input, got, test.want)
			}
		})
	}
}

func TestNormalizeSiteSettings(t *testing.T) {
	t.Parallel()
	iconID := " 42 "
	value, err := NormalizeSiteSettings(UpdateSiteSettings{
		SiteTitle:           "  Alumni Commons  ",
		Tagline:             "  Connect and contribute.  ",
		AdministrationEmail: "admin@example.com",
		PrimaryLocale:       "en",
		Timezone:            "Asia/Dhaka",
		DateFormat:          "F j, Y",
		IconAssetID:         &iconID,
	})
	if err != nil {
		t.Fatal(err)
	}
	if value.SiteTitle != "Alumni Commons" || value.Tagline != "Connect and contribute." {
		t.Fatalf("unexpected normalized text: %#v", value)
	}
	if value.IconAssetID == nil || *value.IconAssetID != "42" {
		t.Fatalf("icon id = %#v, want 42", value.IconAssetID)
	}
}

func TestNormalizeNetworkSettings(t *testing.T) {
	t.Parallel()
	value, err := NormalizeNetworkSettings(UpdateNetworkSettings{
		NetworkName: "  Association Network  ", Locale: "en", Timezone: "Asia/Dhaka",
	})
	if err != nil {
		t.Fatal(err)
	}
	if value.NetworkName != "Association Network" || value.Timezone != "Asia/Dhaka" {
		t.Fatalf("unexpected Network settings: %#v", value)
	}
	for _, input := range []UpdateNetworkSettings{
		{NetworkName: "", Locale: "en", Timezone: "UTC"},
		{NetworkName: "Network", Locale: "en US", Timezone: "UTC"},
		{NetworkName: "Network", Locale: "en", Timezone: "Dhaka"},
	} {
		if _, err := NormalizeNetworkSettings(input); err == nil {
			t.Fatalf("expected invalid Network settings to fail: %#v", input)
		}
	}
}

func TestNormalizeSiteSettingsRejectsInvalidValues(t *testing.T) {
	t.Parallel()
	valid := UpdateSiteSettings{
		SiteTitle:           "Alumni Commons",
		AdministrationEmail: "admin@example.com",
		PrimaryLocale:       "en",
		Timezone:            "UTC",
		DateFormat:          "Y-m-d",
	}
	tests := []struct {
		name   string
		mutate func(*UpdateSiteSettings)
	}{
		{name: "empty title", mutate: func(value *UpdateSiteSettings) { value.SiteTitle = "" }},
		{name: "display-name email", mutate: func(value *UpdateSiteSettings) { value.AdministrationEmail = "Admin <admin@example.com>" }},
		{name: "unknown timezone", mutate: func(value *UpdateSiteSettings) { value.Timezone = "Dhaka" }},
		{name: "space in locale", mutate: func(value *UpdateSiteSettings) { value.PrimaryLocale = "en US" }},
		{name: "empty date format", mutate: func(value *UpdateSiteSettings) { value.DateFormat = "" }},
		{name: "invalid icon", mutate: func(value *UpdateSiteSettings) { id := "0"; value.IconAssetID = &id }},
	}
	for _, test := range tests {
		test := test
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			input := valid
			test.mutate(&input)
			if _, err := NormalizeSiteSettings(input); err == nil {
				t.Fatal("expected validation error")
			}
		})
	}
}

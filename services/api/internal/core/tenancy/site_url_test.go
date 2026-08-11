package tenancy

import (
	"errors"
	"strings"
	"testing"
)

func TestNormalizeSiteURL(t *testing.T) {
	t.Parallel()
	tests := []struct {
		input string
		want  string
	}{
		{input: "localhost:30", want: "http://localhost:30"},
		{input: "portal.localhost:3000/team/", want: "http://portal.localhost:3000/team"},
		{input: "new.AlumniCommons.com/", want: "https://new.alumnicommons.com"},
		{input: "https://new.alumnicommons.com:443/", want: "https://new.alumnicommons.com"},
		{input: "192.168.1.10:8080/site", want: "http://192.168.1.10:8080/site"},
		{input: "8.8.8.8:8443", want: "https://8.8.8.8:8443"},
		{input: "[fd00::1]:8080/site", want: "http://[fd00::1]:8080/site"},
		{input: "[2001:4860:4860::8888]:8443", want: "https://[2001:4860:4860::8888]:8443"},
	}
	for _, test := range tests {
		test := test
		t.Run(test.input, func(t *testing.T) {
			t.Parallel()
			got, err := NormalizeSiteURL(test.input)
			if err != nil || got.URL != test.want {
				t.Fatalf("NormalizeSiteURL(%q) = %#v, %v; want %q", test.input, got, err, test.want)
			}
		})
	}
}

func TestSiteURLRejectsUnsafeOrNonCanonicalBoundaries(t *testing.T) {
	t.Parallel()
	invalid := []string{
		"http://public.example",
		"http://8.8.8.8",
		"https://user:secret@example.com",
		"https://example.com/path?query=1",
		"https://example.com/path#fragment",
		"https://example.com/%2e%2e/admin",
		"https://example.com/a/../admin",
		"https://example.com:0",
		"https://example.com:65536",
		"https://bad_host.example",
		"https://example.com/বাংলা",
		"ftp://example.com",
		"https://example.com/" + strings.Repeat("a", MaxSiteURLLength),
	}
	for _, input := range invalid {
		if _, err := NormalizeSiteURL(input); !errors.Is(err, ErrInvalidSiteURL) {
			t.Fatalf("NormalizeSiteURL(%q) error = %v, want ErrInvalidSiteURL", input, err)
		}
	}
	if _, err := ParseAbsoluteSiteURL("localhost:30"); !errors.Is(err, ErrInvalidSiteURL) {
		t.Fatalf("ParseAbsoluteSiteURL inferred a missing scheme: %v", err)
	}
}

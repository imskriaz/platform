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

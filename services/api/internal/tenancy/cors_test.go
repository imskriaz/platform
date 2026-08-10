package tenancy

import "testing"

func TestOriginHostname(t *testing.T) {
	tests := []struct {
		value string
		want  string
		ok    bool
	}{
		{"https://alumni.example", "alumni.example", true},
		{"http://alpha.localhost:80", "alpha.localhost", true},
		{"ftp://alumni.example", "", false},
		{"https://user@alumni.example", "", false},
		{"https://alumni.example/path", "", false},
	}
	for _, test := range tests {
		got, err := originHostname(test.value)
		if (err == nil) != test.ok || got != test.want {
			t.Errorf("originHostname(%q) = %q, %v", test.value, got, err)
		}
	}
}

func TestRequestedHeadersAllowed(t *testing.T) {
	if !requestedHeadersAllowed("Authorization, Content-Type, X-Request-ID") {
		t.Fatal("expected documented request headers to be allowed")
	}
	if requestedHeadersAllowed("Content-Type, X-Tenant-Domain") {
		t.Fatal("tenant-selection header must not be CORS allowed")
	}
	if !requestedHeadersAllowed("X-AlumniCommons-Site-Path") {
		t.Fatal("site request path header must be allowed")
	}
}

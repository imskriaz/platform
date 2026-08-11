package tenancy

import "testing"

func TestNormalizeRequestOrigin(t *testing.T) {
	tests := []struct {
		origin      string
		requestHost string
		wantOrigin  string
		wantHost    string
		ok          bool
	}{
		{"https://alumni.example", "alumni.example", "https://alumni.example", "alumni.example", true},
		{"https://alumni.example:443", "alumni.example", "https://alumni.example", "alumni.example", true},
		{"https://alumni.example:8443", "alumni.example:8443", "https://alumni.example:8443", "alumni.example", true},
		{"http://alpha.localhost:3000", "alpha.localhost:3000", "http://alpha.localhost:3000", "alpha.localhost", true},
		{"http://alumni.example", "alumni.example", "", "", false},
		{"https://alumni.example:8443", "alumni.example", "", "", false},
		{"https://other.example", "alumni.example", "", "", false},
		{"ftp://alumni.example", "alumni.example", "", "", false},
		{"https://user@alumni.example", "alumni.example", "", "", false},
		{"https://alumni.example/path", "alumni.example", "", "", false},
	}
	for _, test := range tests {
		gotOrigin, gotHost, err := NormalizeRequestOrigin(test.origin, test.requestHost)
		if (err == nil) != test.ok || gotOrigin != test.wantOrigin || gotHost != test.wantHost {
			t.Errorf(
				"NormalizeRequestOrigin(%q, %q) = %q, %q, %v",
				test.origin,
				test.requestHost,
				gotOrigin,
				gotHost,
				err,
			)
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

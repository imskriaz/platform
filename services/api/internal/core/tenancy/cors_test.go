package tenancy

import "testing"

func TestNormalizeRequestOrigin(t *testing.T) {
	tests := []struct {
		origin      string
		scheme      string
		requestHost string
		wantOrigin  string
		ok          bool
	}{
		{"https://alumni.example", "https", "alumni.example", "https://alumni.example", true},
		{"https://alumni.example:443", "https", "alumni.example", "https://alumni.example", true},
		{"https://alumni.example:8443", "https", "alumni.example:8443", "https://alumni.example:8443", true},
		{"http://alpha.localhost:3000", "http", "alpha.localhost:3000", "http://alpha.localhost:3000", true},
		{"http://192.168.1.8:3000", "http", "192.168.1.8:3000", "http://192.168.1.8:3000", true},
		{"http://alumni.example", "http", "alumni.example", "", false},
		{"https://alumni.example", "http", "alumni.example", "", false},
		{"https://alumni.example:8443", "https", "alumni.example", "", false},
		{"https://other.example", "https", "alumni.example", "", false},
		{"ftp://alumni.example", "https", "alumni.example", "", false},
		{"https://user@alumni.example", "https", "alumni.example", "", false},
		{"https://alumni.example/path", "https", "alumni.example", "", false},
	}
	for _, test := range tests {
		gotOrigin, err := NormalizeRequestOrigin(test.origin, test.scheme, test.requestHost)
		if (err == nil) != test.ok || gotOrigin != test.wantOrigin {
			t.Errorf(
				"NormalizeRequestOrigin(%q, %q, %q) = %q, %v",
				test.origin,
				test.scheme,
				test.requestHost,
				gotOrigin,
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
	if requestedHeadersAllowed("If-Match") || requestedHeadersAllowed("Idempotency-Key") {
		t.Fatal("unimplemented request contracts must not be CORS allowed")
	}
}

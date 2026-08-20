package auth

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

func TestNormalizeOriginRequiresCanonicalSecureOrigin(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name    string
		value   string
		want    string
		wantErr bool
	}{
		{name: "https", value: "https://myn.tecnaa.org", want: "https://myn.tecnaa.org"},
		{name: "local Platform alias", value: "http://localhost:3000", want: "http://localhost:3000"},
		{name: "local Site", value: "http://my.ateb.localhost:3000", want: "http://my.ateb.localhost:3000"},
		{name: "public HTTP", value: "http://myn.tecnaa.org", wantErr: true},
		{name: "path", value: "https://myn.tecnaa.org/login", wantErr: true},
		{name: "credentials", value: "https://user@myn.tecnaa.org", wantErr: true},
		{name: "zero port", value: "https://myn.tecnaa.org:0", wantErr: true},
		{name: "IPv6 Site", value: "https://[2001:db8::1]", want: "https://[2001:db8::1]"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := normalizeOrigin(test.value)
			if test.wantErr {
				if err == nil {
					t.Fatalf("normalizeOrigin(%q) = %q, want error", test.value, got)
				}
				return
			}
			if err != nil || got != test.want {
				t.Fatalf("normalizeOrigin(%q) = %q, %v; want %q", test.value, got, err, test.want)
			}
		})
	}
}

func TestSafeLocalReturnPathRejectsRedirectAndControlInputs(t *testing.T) {
	t.Parallel()
	valid := []string{"/", "/admin", "/admin?view=sites"}
	for _, value := range valid {
		if got, err := safeLocalReturnPath(value); err != nil || got != value {
			t.Fatalf("safeLocalReturnPath(%q) = %q, %v", value, got, err)
		}
	}
	invalid := []string{
		"https://evil.example",
		"//evil.example/path",
		"/\\evil",
		"/admin#fragment",
		"/admin\x00next",
		"/" + strings.Repeat("a", 2048),
	}
	for _, value := range invalid {
		if _, err := safeLocalReturnPath(value); !errors.Is(err, ErrInvalidBrowserFlow) {
			t.Fatalf("safeLocalReturnPath(%q) error = %v, want ErrInvalidBrowserFlow", value, err)
		}
	}
}

func TestTargetURLInputIsBounded(t *testing.T) {
	t.Parallel()
	if _, _, _, err := normalizeTargetURL("https://example.com/" + strings.Repeat("a", tenancy.MaxSiteURLLength)); !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("oversized target URL error = %v, want ErrInvalidBrowserFlow", err)
	}
}

func TestBrowserFlowCookieIsSignedBoundAndExpiring(t *testing.T) {
	t.Parallel()
	key := []byte("0123456789abcdef0123456789abcdef")
	state := "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
	verifier := "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"
	now := time.Unix(1_800_000_000, 0).UTC()
	flow := browserFlow{
		Version:      1,
		ExpiresAt:    now.Add(time.Minute).Unix(),
		State:        state,
		Verifier:     verifier,
		ReturnPath:   "/admin",
		SourceURL:    "https://new.atebd.com",
		TargetURL:    "https://myn.atebd.com",
		TargetOrigin: "https://myn.atebd.com",
		NetworkID:    "2",
		SiteID:       "21",
	}
	cookie, err := signBrowserFlow(flow, key)
	if err != nil {
		t.Fatal(err)
	}
	verified, err := verifyBrowserFlow(cookie, key, now)
	if err != nil || verified.State != state || verified.Verifier != verifier {
		t.Fatalf("verify signed flow = %+v, %v", verified, err)
	}
	if _, err := verifyBrowserFlow(cookie+"x", key, now); !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("tampered cookie error = %v", err)
	}
	if _, err := verifyBrowserFlow(cookie, key, now.Add(2*time.Minute)); !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("expired cookie error = %v", err)
	}
}

func TestHandoffCodeAndPKCEBinding(t *testing.T) {
	t.Parallel()
	verifier := "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"
	if challenge := pkceChallenge(verifier); !validOpaqueValue(challenge) {
		t.Fatalf("PKCE challenge %q is not a valid S256 value", challenge)
	}
	id, secret, err := parseHandoffCode("42.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")
	if err != nil || id != "42" || len(secret) != 43 {
		t.Fatalf("parseHandoffCode = %q, %q, %v", id, secret, err)
	}
	for _, value := range []string{"", "42", "0.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "42.short"} {
		if _, _, err := parseHandoffCode(value); !errors.Is(err, ErrInvalidBrowserFlow) {
			t.Fatalf("parseHandoffCode(%q) error = %v", value, err)
		}
	}
}

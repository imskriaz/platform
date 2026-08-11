package auth

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

func TestRequestOriginUsesRequestSchemeAndHost(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name           string
		url            string
		origin         string
		tenantURL      string
		forwardedProto string
		want           string
	}{
		{name: "local request scheme", url: "http://localhost/", want: "http://localhost"},
		{
			name:           "validated public browser origin behind TLS terminator",
			url:            "https://myn.atebd.com/",
			origin:         "https://myn.atebd.com",
			forwardedProto: "https",
			want:           "https://myn.atebd.com",
		},
		{
			name:           "cross-host origin rejected",
			url:            "https://myn.atebd.com/",
			origin:         "https://attacker.example",
			forwardedProto: "https",
			want:           "",
		},
		{
			name:           "insecure public origin rejected",
			url:            "https://myn.atebd.com/",
			origin:         "http://myn.atebd.com",
			forwardedProto: "https",
			want:           "",
		},
		{
			name:           "origin mismatched with resolved tenant rejected",
			url:            "https://myn.atebd.com/",
			origin:         "https://myn.atebd.com",
			tenantURL:      "https://new.atebd.com",
			forwardedProto: "https",
			want:           "",
		},
		{
			name:           "alternate port rejected when request authority differs",
			url:            "https://myn.atebd.com/",
			origin:         "https://myn.atebd.com:8443",
			forwardedProto: "https",
			want:           "",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			app := fiber.New(fiber.Config{
				TrustProxy:       true,
				TrustProxyConfig: fiber.TrustProxyConfig{Proxies: []string{"0.0.0.0"}},
			})
			app.Get("/", func(c fiber.Ctx) error {
				tenantURL := test.tenantURL
				if tenantURL == "" {
					tenantURL = test.url
				}
				address, err := tenancy.ParseAbsoluteSiteURL(tenantURL)
				if err != nil {
					return err
				}
				c.Locals(tenancy.LocalKey, tenancy.TenantContext{
					NetworkID: "2", SiteID: "21", URL: address.URL,
					Origin: address.Origin, PathPrefix: address.PathPrefix,
				})
				return c.SendString(requestOrigin(c))
			})
			request := httptest.NewRequest(http.MethodGet, test.url, nil)
			if test.forwardedProto != "" {
				request.Header.Set(fiber.HeaderXForwardedProto, test.forwardedProto)
			}
			if test.origin != "" {
				request.Header.Set(fiber.HeaderOrigin, test.origin)
			}
			response, err := app.Test(request)
			if err != nil {
				t.Fatalf("test request: %v", err)
			}
			defer response.Body.Close()
			body, err := io.ReadAll(response.Body)
			if err != nil {
				t.Fatalf("read response: %v", err)
			}
			if got := string(body); got != test.want {
				t.Fatalf("requestOrigin() = %q, want %q", got, test.want)
			}
		})
	}
}

func TestBrowserCookiesUseCanonicalHostSecurity(t *testing.T) {
	t.Parallel()

	expiresAt := time.Now().Add(time.Hour)
	writers := []struct {
		name  string
		write func(fiber.Ctx)
	}{
		{name: "set session", write: func(c fiber.Ctx) { setSessionCookie(c, "opaque-token", expiresAt) }},
		{name: "clear session", write: clearSessionCookie},
		{name: "set flow", write: func(c fiber.Ctx) { setBrowserFlowCookie(c, "signed-flow", expiresAt) }},
		{name: "clear flow", write: clearBrowserFlowCookie},
	}
	environments := []struct {
		name       string
		url        string
		origin     string
		wantSecure bool
	}{
		{name: "public HTTP without Origin", url: "http://myn.atebd.com/", wantSecure: true},
		{
			name: "public browser behind TLS terminator", url: "http://myn.atebd.com/",
			origin: "https://myn.atebd.com", wantSecure: true,
		},
		{name: "localhost HTTP", url: "http://localhost/", wantSecure: false},
	}
	for _, writer := range writers {
		for _, environment := range environments {
			t.Run(writer.name+"/"+environment.name, func(t *testing.T) {
				app := fiber.New()
				app.Post("/", func(c fiber.Ctx) error {
					writer.write(c)
					return c.SendStatus(fiber.StatusNoContent)
				})
				request := httptest.NewRequest(http.MethodPost, environment.url, nil)
				if environment.origin != "" {
					request.Header.Set(fiber.HeaderOrigin, environment.origin)
				}
				response, err := app.Test(request)
				if err != nil {
					t.Fatalf("test request: %v", err)
				}
				defer response.Body.Close()
				cookie := strings.ToLower(response.Header.Get(fiber.HeaderSetCookie))
				for _, required := range []string{"httponly", "samesite=lax"} {
					if !strings.Contains(cookie, required) {
						t.Fatalf("cookie %q does not contain %q", cookie, required)
					}
				}
				if gotSecure := strings.Contains(cookie, "secure"); gotSecure != environment.wantSecure {
					t.Fatalf("cookie Secure = %t, want %t: %q", gotSecure, environment.wantSecure, cookie)
				}
			})
		}
	}
}

func TestBrowserThrottleErrorIsRetryable(t *testing.T) {
	t.Parallel()
	app := fiber.New()
	app.Get("/", func(c fiber.Ctx) error { return browserAuthError(c, ErrBrowserFlowThrottled) })
	response, err := app.Test(httptest.NewRequest(http.MethodGet, "http://localhost/", nil))
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != fiber.StatusTooManyRequests {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusTooManyRequests)
	}
	if response.Header.Get(fiber.HeaderRetryAfter) != "60" {
		t.Fatalf("Retry-After = %q, want 60", response.Header.Get(fiber.HeaderRetryAfter))
	}
}

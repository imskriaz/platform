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
		name       string
		url        string
		origin     string
		tenantHost string
		want       string
	}{
		{name: "local request scheme", url: "http://localhost/", want: "http://localhost"},
		{
			name:   "validated public browser origin behind TLS terminator",
			url:    "http://myn.atebd.com/",
			origin: "https://myn.atebd.com",
			want:   "https://myn.atebd.com",
		},
		{
			name:   "cross-host origin rejected",
			url:    "http://myn.atebd.com/",
			origin: "https://attacker.example",
			want:   "",
		},
		{
			name:   "insecure public origin rejected",
			url:    "http://myn.atebd.com/",
			origin: "http://myn.atebd.com",
			want:   "",
		},
		{
			name:       "origin mismatched with resolved tenant rejected",
			url:        "http://myn.atebd.com/",
			origin:     "https://myn.atebd.com",
			tenantHost: "new.atebd.com",
			want:       "",
		},
		{
			name:   "alternate port rejected when request authority differs",
			url:    "http://myn.atebd.com/",
			origin: "https://myn.atebd.com:8443",
			want:   "",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			app := fiber.New()
			app.Get("/", func(c fiber.Ctx) error {
				tenantHost := test.tenantHost
				if tenantHost == "" {
					tenantHost = tenancy.NormalizeHost(c.Hostname())
				}
				c.Locals(tenancy.LocalKey, tenancy.TenantContext{
					NetworkID: "2", SiteID: "21", Hostname: tenantHost, PathPrefix: "/",
				})
				return c.SendString(requestOrigin(c))
			})
			request := httptest.NewRequest(http.MethodGet, test.url, nil)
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

package tenancy

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestTenantContextTransportExposesOnlyCanonicalSiteURL(t *testing.T) {
	t.Parallel()
	encoded, err := json.Marshal(TenantContext{
		NetworkID: "2", SiteID: "21", URL: "https://myn.atebd.com",
		Origin: "https://myn.atebd.com", PathPrefix: "/", Scope: "site",
	})
	if err != nil {
		t.Fatal(err)
	}
	value := string(encoded)
	if !strings.Contains(value, `"url":"https://myn.atebd.com"`) {
		t.Fatalf("tenant transport omits canonical URL: %s", value)
	}
	for _, removed := range []string{`"hostname"`, `"origin"`, `"path_prefix"`} {
		if strings.Contains(value, removed) {
			t.Fatalf("tenant transport exposes removed field %s: %s", removed, value)
		}
	}
}

func TestNormalizeRequestPath(t *testing.T) {
	tests := map[string]string{
		"":                     "/",
		"/":                    "/",
		"/school/alumni":       "/school/alumni",
		"/school/alumni/":      "/school/alumni/",
		"/school//alumni/page": "/school//alumni/page",
	}
	for input, want := range tests {
		got, err := NormalizeRequestPath(input)
		if err != nil || got != want {
			t.Fatalf("NormalizeRequestPath(%q) = %q, %v; want %q", input, got, err, want)
		}
	}
	for _, input := range []string{"alumni", "/school/../admin", "/school?preview=1", "/%2e%2e/admin", "/bad\\path"} {
		if _, err := NormalizeRequestPath(input); err == nil {
			t.Fatalf("NormalizeRequestPath(%q) accepted unsafe path", input)
		}
	}
}

func TestMiddlewareFailsClosedWithoutDatabase(t *testing.T) {
	app := fiber.New()
	app.Use(Middleware(nil))
	app.Get("/", func(c fiber.Ctx) error { return c.SendStatus(204) })

	request := httptest.NewRequest("GET", "http://localhost/", nil)
	request.Header.Set(SitePathHeader, "/school")
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != 503 {
		t.Fatalf("status = %d, want 503", response.StatusCode)
	}
	if !strings.Contains(response.Header.Get(fiber.HeaderVary), SitePathHeader) {
		t.Fatalf("Vary = %q, want %s", response.Header.Get(fiber.HeaderVary), SitePathHeader)
	}
}

func TestSiteSurfaceValuesAreStable(t *testing.T) {
	if SiteSurfaceMember != "member" || SiteSurfaceWebsite != "website" {
		t.Fatalf("unexpected Site surface values: %q %q", SiteSurfaceMember, SiteSurfaceWebsite)
	}
}

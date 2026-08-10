package tenancy

import (
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestNormalizeHost(t *testing.T) {
	tests := map[string]string{
		"Example.COM:3000":    "example.com",
		"portal.example.com.": "portal.example.com",
		"  LOCALHOST  ":       "localhost",
		"[::1]:8080":          "::1",
	}
	for input, want := range tests {
		if got := NormalizeHost(input); got != want {
			t.Fatalf("NormalizeHost(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestNormalizePath(t *testing.T) {
	tests := map[string]string{
		"":                          "/",
		"/":                         "/",
		"alumni":                    "/alumni",
		"//school///alumni/":        "/school/alumni",
		"/school/alumni?preview=1":  "/school/alumni",
		"/school/alumni#leadership": "/school/alumni",
	}
	for input, want := range tests {
		if got := NormalizePath(input); got != want {
			t.Fatalf("NormalizePath(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestCandidatePathPrefixes(t *testing.T) {
	want := []string{"/", "/schools", "/schools/textile", "/schools/textile/admin"}
	got := candidatePathPrefixes("/schools/textile/admin")
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("candidatePathPrefixes() = %#v, want %#v", got, want)
	}
}

func TestMiddlewareFailsClosedWithoutDatabase(t *testing.T) {
	app := fiber.New()
	app.Use(Middleware(nil))
	app.Get("/", func(c fiber.Ctx) error { return c.SendStatus(204) })

	request := httptest.NewRequest("GET", "http://portal.example.com/", nil)
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != 503 {
		t.Fatalf("status = %d, want 503", response.StatusCode)
	}
}

func TestTenantContextHasNoRootFallback(t *testing.T) {
	if got := (TenantContext{}).GetNetworkID(); got != "" {
		t.Fatalf("empty tenant returned fallback network %q", got)
	}
}

func TestSiteSurfaceValuesAreStable(t *testing.T) {
	if SiteSurfaceMember != "member" || SiteSurfaceWebsite != "website" {
		t.Fatalf("unexpected Site surface values: %q %q", SiteSurfaceMember, SiteSurfaceWebsite)
	}
}

package packages

import (
	"io"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

func TestModuleRoutesAreRegisteredOnceAndGatedByEffectiveActivation(t *testing.T) {
	t.Parallel()
	module := testModule("sample")
	module.RegisterRoutes = func(router fiber.Router) {
		router.Get("/ping", func(c fiber.Ctx) error { return c.SendStatus(fiber.StatusNoContent) })
	}
	catalog, err := NewCatalog(module)
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{}
	service := NewService(catalog, store)
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(tenancy.LocalKey, tenancy.TenantContext{
			NetworkID: "10", SiteID: "20", URL: "https://site.example",
			Origin: "https://site.example", PathPrefix: "/", Scope: "site",
		})
		return c.Next()
	})
	Register(app, service, catalog, nil, nil)

	response, err := app.Test(httptest.NewRequest("GET", "/api/v1/modules/sample/ping", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusNotFound {
		t.Fatalf("inactive status = %d", response.StatusCode)
	}
	store.rows = []LifecycleRow{{ID: "1", NetworkID: "10", SiteID: "20", PackageKey: "sample", PackageType: TypeModule, Status: StateEnabled}}
	response, err = app.Test(httptest.NewRequest("GET", "/api/v1/modules/sample/ping", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusNoContent {
		t.Fatalf("active status = %d", response.StatusCode)
	}
}

func TestModuleGateRequiresEffectiveDependencyClosure(t *testing.T) {
	t.Parallel()
	module := testModule("sample", Dependency{Key: "english", Version: "1.0.0"})
	module.RegisterRoutes = func(router fiber.Router) {
		router.Get("/ping", func(c fiber.Ctx) error { return c.SendStatus(fiber.StatusNoContent) })
	}
	catalog, err := NewCatalog(EnglishLanguage(), module)
	if err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{rows: []LifecycleRow{
		{ID: "1", NetworkID: "10", SiteID: "20", PackageKey: "sample", PackageType: TypeModule, Status: StateEnabled},
		{ID: "2", PackageKey: "english", PackageType: TypeLanguage, Status: StateEnabled},
		{ID: "3", NetworkID: "10", PackageKey: "english", PackageType: TypeLanguage, Status: StateDisabled},
	}}
	service := NewService(catalog, store)
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(tenancy.LocalKey, tenancy.TenantContext{
			NetworkID: "10", SiteID: "20", URL: "https://site.example",
			Origin: "https://site.example", PathPrefix: "/", Scope: "site",
		})
		return c.Next()
	})
	Register(app, service, catalog, nil, nil)
	response, err := app.Test(httptest.NewRequest("GET", "/api/v1/modules/sample/ping", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusNotFound {
		t.Fatalf("inactive dependency status = %d", response.StatusCode)
	}
}

func TestPackageAdminRoutesRequireAuthenticationAndValidateFilters(t *testing.T) {
	t.Parallel()
	catalog, err := NewCatalog(EnglishLanguage())
	if err != nil {
		t.Fatal(err)
	}
	service := NewService(catalog, &memoryStore{})
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(tenancy.LocalKey, tenancy.TenantContext{NetworkID: "10", SiteID: "20"})
		if c.Get("X-Test-Admin") == "true" {
			c.Locals(auth.PrincipalKey, auth.User{ID: "2", NetworkRole: "administrator"})
		}
		return c.Next()
	})
	Register(app, service, catalog, nil, nil)

	request := httptest.NewRequest("GET", "/api/v1/admin/packages?scope_type=site", nil)
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("anonymous status = %d", response.StatusCode)
	}
	request = httptest.NewRequest("GET", "/api/v1/admin/packages?scope_type=site&limit=101", nil)
	request.Header.Set("X-Test-Admin", "true")
	response, err = app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("invalid filter status = %d", response.StatusCode)
	}
	request = httptest.NewRequest("PUT", "/api/v1/admin/packages/english/state", strings.NewReader(
		`{"scope":{"scope_type":"site","network_id":"999"},"desired_state":"enabled","revision":"`+strings.Repeat("a", 43)+`"}`,
	))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Test-Admin", "true")
	response, err = app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("client-selected mutation tenant status = %d", response.StatusCode)
	}
}

func TestRevisionInputContract(t *testing.T) {
	t.Parallel()
	valid := strings.Repeat("a", 43)
	if !revisionPattern.MatchString(valid) {
		t.Fatalf("valid revision %q was rejected", valid)
	}
	for _, value := range []string{"", "contains space", strings.Repeat("a", 42), strings.Repeat("a", 44), strings.Repeat(".", 43)} {
		if revisionPattern.MatchString(value) {
			t.Fatalf("invalid revision %q was accepted", value)
		}
	}
}

func TestPackageScopeUsesResolvedTenantAndRejectsClientTenantIDs(t *testing.T) {
	t.Parallel()
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(tenancy.LocalKey, tenancy.TenantContext{
			NetworkID: "10", SiteID: "20", URL: "https://site.example",
			Origin: "https://site.example", PathPrefix: "/", Scope: "site",
		})
		return c.Next()
	})
	app.Get("/scope", func(c fiber.Ctx) error {
		scope, err := requestScope(c, ScopeSite)
		if err != nil {
			return err
		}
		return c.JSON(scope)
	})
	response, err := app.Test(httptest.NewRequest("GET", "/scope", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusOK {
		t.Fatalf("status = %d", response.StatusCode)
	}
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if got := string(body); !strings.Contains(got, `"network_id":"10"`) || !strings.Contains(got, `"site_id":"20"`) || strings.Contains(got, "999") || strings.Contains(got, "888") {
		t.Fatalf("resolved scope = %s", got)
	}

	app.Get("/query-scope", func(c fiber.Ctx) error {
		_, err := queryScope(c)
		if err != nil {
			return c.SendStatus(fiber.StatusBadRequest)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
	response, err = app.Test(httptest.NewRequest("GET", "/query-scope?scope_type=site&network_id=999&site_id=888", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("client-selected tenant status = %d", response.StatusCode)
	}
}

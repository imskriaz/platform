package roles

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

type platformURLStore struct{ value *string }

func (store platformURLStore) PlatformURL(context.Context) (*string, error) {
	return store.value, nil
}

func TestPlatformRoleScopeRequiresConfiguredPlatformSite(t *testing.T) {
	configuredURL := "https://platform.example.test"
	app := roleTestApp(auth.User{ID: "1", PlatformAdmin: true}, tenancy.TenantContext{
		NetworkID: "1", SiteID: "11", URL: "https://another.example.test",
	})
	Register(app, nil, platformURLStore{value: &configuredURL})
	response, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/admin/roles?scope_type=platform", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusForbidden)
	}
}

func TestRoleRoutesDoNotExposeHiddenAuthorityRoles(t *testing.T) {
	service, _ := newTestService(t)
	app := roleTestApp(auth.User{ID: "2", NetworkRole: "administrator"}, tenancy.TenantContext{
		NetworkID: "1", SiteID: "11", URL: "https://network.example.test",
	})
	Register(app, service, nil)
	for _, roleKey := range []string{"platform_admin", "network_admin"} {
		response, err := app.Test(httptest.NewRequest(
			http.MethodGet,
			"/api/v1/admin/roles/"+roleKey+"?scope_type=network",
			nil,
		))
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != http.StatusNotFound {
			t.Fatalf("%s status = %d, want %d", roleKey, response.StatusCode, http.StatusNotFound)
		}
	}
}

func TestAdministratorRoleCannotBeModified(t *testing.T) {
	service, _ := newTestService(t)
	app := roleTestApp(auth.User{ID: "2", NetworkRole: "administrator"}, tenancy.TenantContext{
		NetworkID: "1", SiteID: "11", URL: "https://network.example.test",
	})
	Register(app, service, nil)
	request := httptest.NewRequest(
		http.MethodPut,
		"/api/v1/admin/roles/admin",
		strings.NewReader(`{"scope_type":"network","revision":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","capabilities":[]}`),
	)
	request.Header.Set("Content-Type", "application/json")
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusForbidden)
	}
}

func TestAssignedSiteAdministratorCanReachOnlySiteRoleManagement(t *testing.T) {
	service, store := newTestService(t)
	store.assignments["42"] = RoleAdmin
	app := roleTestApp(auth.User{ID: "42"}, tenancy.TenantContext{
		NetworkID: "1", SiteID: "11", URL: "https://site.example.test",
	})
	Register(app, service, nil)

	siteResponse, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/admin/roles?scope_type=site", nil))
	if err != nil {
		t.Fatal(err)
	}
	if siteResponse.StatusCode != http.StatusOK {
		t.Fatalf("Site status = %d, want %d", siteResponse.StatusCode, http.StatusOK)
	}

	networkResponse, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/admin/roles?scope_type=network", nil))
	if err != nil {
		t.Fatal(err)
	}
	if networkResponse.StatusCode != http.StatusForbidden {
		t.Fatalf("Network status = %d, want %d", networkResponse.StatusCode, http.StatusForbidden)
	}
}

func TestScopeCapabilityMiddlewareUsesExactHostScope(t *testing.T) {
	service, store := newTestService(t)
	store.assignments["42"] = RoleAdmin
	app := roleTestApp(auth.User{ID: "42"}, tenancy.TenantContext{
		NetworkID: "1", SiteID: "11", URL: "https://site.example.test",
	})
	app.Get("/site", RequireScopeCapability(service, nil, ScopeSite, "core.posts", Action("publish")), func(c fiber.Ctx) error {
		return c.SendStatus(http.StatusNoContent)
	})
	app.Get("/network", RequireScopeCapability(service, nil, ScopeNetwork, "core.packages", Action("manage")), func(c fiber.Ctx) error {
		return c.SendStatus(http.StatusNoContent)
	})

	siteResponse, err := app.Test(httptest.NewRequest(http.MethodGet, "/site", nil))
	if err != nil {
		t.Fatal(err)
	}
	if siteResponse.StatusCode != http.StatusNoContent {
		t.Fatalf("Site capability status = %d, want %d", siteResponse.StatusCode, http.StatusNoContent)
	}

	networkResponse, err := app.Test(httptest.NewRequest(http.MethodGet, "/network", nil))
	if err != nil {
		t.Fatal(err)
	}
	if networkResponse.StatusCode != http.StatusForbidden {
		t.Fatalf("Network capability status = %d, want %d", networkResponse.StatusCode, http.StatusForbidden)
	}
}

func roleTestApp(user auth.User, tenant tenancy.TenantContext) *fiber.App {
	tenant.Origin = tenant.URL
	tenant.PathPrefix = "/"
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(auth.PrincipalKey, user)
		c.Locals(tenancy.LocalKey, tenant)
		return c.Next()
	})
	return app
}

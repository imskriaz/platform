package roles

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/settings"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

type platformURLStore struct{ value *string }

func (store platformURLStore) GetPlatformURL(context.Context) (*string, error) {
	return store.value, nil
}
func (platformURLStore) PutPlatformURL(context.Context, string) error { return nil }

func TestPlatformRoleScopeRequiresConfiguredPlatformSite(t *testing.T) {
	configuredURL := "https://platform.example.test"
	app := roleTestApp(auth.User{ID: "1", PlatformAdmin: true}, tenancy.TenantContext{
		NetworkID: "1", SiteID: "11", URL: "https://another.example.test",
	})
	Register(app, nil, settings.NewService(platformURLStore{value: &configuredURL}))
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

package settings

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

type settingsRoleAuthority struct{ allowedScope roles.ScopeType }

func (authority settingsRoleAuthority) Allowed(_ context.Context, _ roles.Actor, scope roles.Scope, _ string, _ roles.Action) (bool, error) {
	return scope.ScopeType == authority.allowedScope, nil
}

func TestSiteSettingsRoutesRequireAdministrator(t *testing.T) {
	t.Parallel()
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(auth.PrincipalKey, auth.User{ID: "1", NetworkRole: "member"})
		return c.Next()
	})
	Register(app, NewService(&memoryStore{}, "https://platform.example.com"), nil)
	response, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/admin/site/settings", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusForbidden {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusForbidden)
	}
}

func TestSiteSettingsRouteUpdatesResolvedSite(t *testing.T) {
	t.Parallel()
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(auth.PrincipalKey, auth.User{ID: "1", NetworkRole: "administrator"})
		c.Locals(tenancy.LocalKey, tenancy.TenantContext{
			NetworkID: "2", SiteID: "3", URL: "https://example.com",
			Origin: "https://example.com", PathPrefix: "/", Scope: "site",
		})
		return c.Next()
	})
	Register(app, NewService(&memoryStore{}, "https://platform.example.com"), nil)
	body := bytes.NewBufferString(`{"site_title":"Example","tagline":"Connect","administration_email":"admin@example.com","primary_locale":"en","timezone":"UTC","date_format":"Y-m-d","icon_asset_id":null}`)
	request := httptest.NewRequest(http.MethodPut, "/api/v1/admin/site/settings", body)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusOK {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusOK)
	}
	var value SiteSettings
	if err := json.NewDecoder(response.Body).Decode(&value); err != nil {
		t.Fatal(err)
	}
	if value.SiteTitle != "Example" || value.Timezone != "UTC" {
		t.Fatalf("unexpected settings: %#v", value)
	}
}

func TestAssignedSiteAdministratorCanUseSiteSettingsOnly(t *testing.T) {
	t.Parallel()
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(auth.PrincipalKey, auth.User{ID: "42", NetworkRole: "member"})
		c.Locals(tenancy.LocalKey, tenancy.TenantContext{
			NetworkID: "2", SiteID: "3", URL: "https://example.com",
			Origin: "https://example.com", PathPrefix: "/", Scope: "site",
		})
		return c.Next()
	})
	Register(app, NewService(&memoryStore{}, "https://platform.example.com"), settingsRoleAuthority{allowedScope: roles.ScopeSite})
	response, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/admin/site/settings", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusOK {
		t.Fatalf("Site status = %d, want %d", response.StatusCode, fiber.StatusOK)
	}
	networkResponse, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/admin/network/settings", nil))
	if err != nil {
		t.Fatal(err)
	}
	if networkResponse.StatusCode != fiber.StatusForbidden {
		t.Fatalf("Network status = %d, want %d", networkResponse.StatusCode, fiber.StatusForbidden)
	}
}

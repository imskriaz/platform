package main

import (
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/admin"
	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/platformdb"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/gofiber/fiber/v3"
)

func TestPlatformDatabaseRouteRequiresDedicatedCapability(t *testing.T) {
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(tenancy.LocalKey, tenancy.TenantContext{
			NetworkID: "1", SiteID: "11", Domain: "localhost", Scope: "site", AccountID: "101",
		})
		c.Locals(authz.PrincipalLocalKey, authz.Principal{
			AccountID: "101", SessionID: "1", SessionScope: authz.ScopePlatform,
			PlatformAccess: true,
			Platform:       authz.PermissionSet{Grants: []string{authz.PermissionDashboardRead}},
		})
		return c.Next()
	})
	registerAdminRoutes(app, admin.NewService(nil), platformdb.NewService(nil), authz.NewContextService(nil))

	request := httptest.NewRequest("GET", "/api/v1/admin/platform/database", nil)
	response, err := app.Test(request)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	if response.StatusCode != fiber.StatusForbidden {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusForbidden)
	}
}

func TestPlatformDatabaseRouteFailsClosedWhenDatabaseIsUnavailable(t *testing.T) {
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(tenancy.LocalKey, tenancy.TenantContext{
			NetworkID: "1", SiteID: "11", Domain: "localhost", Scope: "site", AccountID: "101",
		})
		c.Locals(authz.PrincipalLocalKey, authz.Principal{
			AccountID: "101", SessionID: "1", SessionScope: authz.ScopePlatform,
			PlatformAccess: true,
			Platform:       authz.PermissionSet{Grants: []string{authz.PermissionAdminDatabaseRead}},
		})
		return c.Next()
	})
	registerAdminRoutes(app, admin.NewService(nil), platformdb.NewService(nil), authz.NewContextService(nil))

	request := httptest.NewRequest("GET", "/api/v1/admin/platform/database", nil)
	response, err := app.Test(request)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	if response.StatusCode != fiber.StatusServiceUnavailable {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusServiceUnavailable)
	}
	var body struct {
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body.Error.Code != "platform_database_unavailable" {
		t.Fatalf("error code = %q", body.Error.Code)
	}
}

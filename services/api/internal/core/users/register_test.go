package users

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/gofiber/fiber/v3"
)

func TestAdminUserRoutesFailClosedAtTheirScope(t *testing.T) {
	tests := []struct {
		name      string
		path      string
		principal auth.User
		status    int
	}{
		{
			name:      "Platform route rejects Network administrator",
			path:      "/api/v1/admin/platform/users",
			principal: auth.User{ID: "7", NetworkRole: "administrator"},
			status:    http.StatusForbidden,
		},
		{
			name:      "Network route rejects standard user",
			path:      "/api/v1/admin/network/users",
			principal: auth.User{ID: "8", NetworkRole: "member"},
			status:    http.StatusForbidden,
		},
		{
			name:      "Platform edit rejects Network administrator",
			path:      "/api/v1/admin/platform/users/9",
			principal: auth.User{ID: "7", NetworkRole: "administrator"},
			status:    http.StatusForbidden,
		},
		{
			name:      "Platform contextual roles reject Network administrator",
			path:      "/api/v1/admin/platform/users/role-options?scope_type=network&network_id=1",
			principal: auth.User{ID: "7", NetworkRole: "administrator"},
			status:    http.StatusForbidden,
		},
		{
			name:      "Network edit rejects standard user",
			path:      "/api/v1/admin/network/users/9",
			principal: auth.User{ID: "8", NetworkRole: "member"},
			status:    http.StatusForbidden,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			app := fiber.New()
			app.Use(func(c fiber.Ctx) error {
				c.Locals(auth.PrincipalKey, test.principal)
				return c.Next()
			})
			Register(app, nil, nil)
			response, err := app.Test(httptest.NewRequest(http.MethodGet, test.path, nil))
			if err != nil {
				t.Fatal(err)
			}
			if response.StatusCode != test.status {
				t.Fatalf("status = %d, want %d", response.StatusCode, test.status)
			}
		})
	}
}

func TestAdminUserRoutesRejectMalformedPagination(t *testing.T) {
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(auth.PrincipalKey, auth.User{ID: "7", PlatformAdmin: true})
		return c.Next()
	})
	Register(app, nil, nil)
	for _, query := range []string{"limit=nope", "limit=201", "limit=0", "offset=-1"} {
		response, err := app.Test(httptest.NewRequest(
			http.MethodGet,
			"/api/v1/admin/platform/users?"+query,
			nil,
		))
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != http.StatusBadRequest {
			t.Fatalf("query %q status = %d, want %d", query, response.StatusCode, http.StatusBadRequest)
		}
	}
}

func TestNetworkUserRoutesRejectUnknownRoleScopeBeforeRepositoryAccess(t *testing.T) {
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(auth.PrincipalKey, auth.User{ID: "7", NetworkRole: "administrator"})
		return c.Next()
	})
	Register(app, nil, nil)
	response, err := app.Test(httptest.NewRequest(
		http.MethodGet,
		"/api/v1/admin/network/users?scope_type=platform",
		nil,
	))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusBadRequest)
	}
}

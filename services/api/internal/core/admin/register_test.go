package admin

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/gofiber/fiber/v3"
)

func TestNetworkSiteRoutesFailClosedForStandardUsers(t *testing.T) {
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(auth.PrincipalKey, auth.User{ID: "8", NetworkRole: "member"})
		return c.Next()
	})
	Register(app, nil, nil, nil, nil)

	response, err := app.Test(httptest.NewRequest(
		http.MethodGet,
		"/api/v1/admin/network/sites",
		nil,
	))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusForbidden)
	}
}

func TestNetworkSiteWritesRejectClientSelectedOwnershipAndPlatformFacts(t *testing.T) {
	tests := []struct {
		method string
		path   string
		body   string
	}{
		{
			method: http.MethodPost,
			path:   "/api/v1/admin/network/sites",
			body:   `{"network_id":"99","name":"Site","url":"https://example.test","default_locale":"en","primary":false}`,
		},
		{
			method: http.MethodPatch,
			path:   "/api/v1/admin/network/sites/12",
			body:   `{"name":"Site","default_locale":"en","url":"https://other.example.test"}`,
		},
	}

	for _, test := range tests {
		app := fiber.New()
		app.Use(func(c fiber.Ctx) error {
			c.Locals(auth.PrincipalKey, auth.User{ID: "7", NetworkRole: "administrator"})
			return c.Next()
		})
		Register(app, nil, nil, nil, nil)
		request := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
		request.Header.Set("Content-Type", "application/json")
		response, err := app.Test(request)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != http.StatusBadRequest {
			t.Fatalf("%s %s status = %d, want %d", test.method, test.path, response.StatusCode, http.StatusBadRequest)
		}
	}
}

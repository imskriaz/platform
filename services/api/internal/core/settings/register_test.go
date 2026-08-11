package settings

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/gofiber/fiber/v3"
)

func TestPlatformSettingsRoutesRequirePlatformAdministrator(t *testing.T) {
	t.Parallel()
	app := fiber.New()
	Register(app, NewService(&memoryStore{}))

	response, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/admin/platform/settings", nil))
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusForbidden {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusForbidden)
	}
}

func TestPlatformSettingsRoutesReadAndUpdateCanonicalValue(t *testing.T) {
	t.Parallel()
	store := &memoryStore{}
	app := platformAdminApp(store)

	getResponse, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/admin/platform/settings", nil))
	if err != nil {
		t.Fatal(err)
	}
	if getResponse.StatusCode != fiber.StatusOK {
		t.Fatalf("initial GET status = %d, want %d", getResponse.StatusCode, fiber.StatusOK)
	}
	var initial PlatformSettings
	if err := json.NewDecoder(getResponse.Body).Decode(&initial); err != nil {
		t.Fatal(err)
	}
	if initial.PlatformURL != nil {
		t.Fatalf("initial platform URL = %q, want null", *initial.PlatformURL)
	}

	body := bytes.NewBufferString(`{"platform_url":"https://new.AlumniCommons.com/"}`)
	putRequest := httptest.NewRequest(http.MethodPut, "/api/v1/admin/platform/settings", body)
	putRequest.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	putResponse, err := app.Test(putRequest)
	if err != nil {
		t.Fatal(err)
	}
	if putResponse.StatusCode != fiber.StatusOK {
		t.Fatalf("PUT status = %d, want %d", putResponse.StatusCode, fiber.StatusOK)
	}
	var updated PlatformSettings
	if err := json.NewDecoder(putResponse.Body).Decode(&updated); err != nil {
		t.Fatal(err)
	}
	if updated.PlatformURL == nil || *updated.PlatformURL != "https://new.alumnicommons.com" {
		t.Fatalf("updated platform URL = %#v", updated.PlatformURL)
	}
}

func TestPlatformSettingsRouteRejectsUnknownInput(t *testing.T) {
	t.Parallel()
	app := platformAdminApp(&memoryStore{})
	body := bytes.NewBufferString(`{"platform_url":"https://new.alumnicommons.com","secret":"value"}`)
	request := httptest.NewRequest(http.MethodPut, "/api/v1/admin/platform/settings", body)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusBadRequest)
	}
}

func TestPlatformSettingsRouteRejectsTrailingJSON(t *testing.T) {
	t.Parallel()
	app := platformAdminApp(&memoryStore{})
	body := bytes.NewBufferString(`{"platform_url":"https://new.alumnicommons.com"} {}`)
	request := httptest.NewRequest(http.MethodPut, "/api/v1/admin/platform/settings", body)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusBadRequest)
	}
}

func platformAdminApp(store store) *fiber.App {
	app := fiber.New()
	app.Use(func(c fiber.Ctx) error {
		c.Locals(auth.PrincipalKey, auth.User{ID: "1", PlatformAdmin: true})
		return c.Next()
	})
	Register(app, NewService(store))
	return app
}

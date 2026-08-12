package auth

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestAuthRoutesRejectNonCanonicalJSON(t *testing.T) {
	t.Parallel()
	service, err := NewService(
		nil,
		nil,
		true,
		"0123456789abcdef0123456789abcdef",
	)
	if err != nil {
		t.Fatal(err)
	}
	app := fiber.New()
	Register(app, service)

	tests := []struct {
		path string
		body string
	}{
		{path: "/api/v1/auth/otp/request", body: `{"email":"member@example.com","unknown":true}`},
		{path: "/api/v1/auth/otp/verify", body: `{"email":"member@example.com","code":"123456","client_type":"web"} {}`},
		{path: "/api/v1/auth/browser/start", body: `{"return_path":"/admin","unknown":true}`},
		{path: "/api/v1/auth/browser/exchange", body: `{"code":"invalid","state":"invalid"} {}`},
	}
	for _, test := range tests {
		test := test
		t.Run(test.path, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, test.path, strings.NewReader(test.body))
			request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
			response, err := app.Test(request)
			if err != nil {
				t.Fatal(err)
			}
			defer response.Body.Close()
			if response.StatusCode != fiber.StatusBadRequest {
				t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusBadRequest)
			}
			if response.Header.Get(fiber.HeaderCacheControl) != "no-store" {
				t.Fatalf("Cache-Control = %q, want no-store", response.Header.Get(fiber.HeaderCacheControl))
			}
		})
	}
}

func TestAuthSessionResponseIsNeverCacheable(t *testing.T) {
	t.Parallel()
	service, err := NewService(
		nil,
		nil,
		true,
		"0123456789abcdef0123456789abcdef",
	)
	if err != nil {
		t.Fatal(err)
	}
	app := fiber.New()
	Register(app, service)
	response, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/auth/session", nil))
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != fiber.StatusOK {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusOK)
	}
	if response.Header.Get(fiber.HeaderCacheControl) != "no-store" ||
		response.Header.Get(fiber.HeaderPragma) != "no-cache" {
		t.Fatalf("sensitive response cache headers = %q, %q", response.Header.Get(fiber.HeaderCacheControl), response.Header.Get(fiber.HeaderPragma))
	}
}

func TestSessionTokenUsesStandardBearerCredential(t *testing.T) {
	t.Parallel()
	app := fiber.New()
	app.Get("/", func(c fiber.Ctx) error {
		return c.SendString(SessionToken(c))
	})

	request := httptest.NewRequest(http.MethodGet, "/", nil)
	request.Header.Set(fiber.HeaderAuthorization, "Bearer mobile-session-token")
	request.AddCookie(&http.Cookie{Name: SessionCookieName, Value: "browser-session-token"})
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if string(body) != "mobile-session-token" {
		t.Fatalf("session token = %q, want Bearer credential", string(body))
	}
}

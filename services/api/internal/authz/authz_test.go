package authz

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/gofiber/fiber/v3"
)

func TestParseBearerHeaderAndHash(t *testing.T) {
	if token, present, err := ParseBearerHeader(""); token != "" || present || err != nil {
		t.Fatalf("empty header = (%q, %v, %v)", token, present, err)
	}
	tokenValue := strings.Repeat("a", minimumBearerLength)
	token, present, err := ParseBearerHeader("bearer " + tokenValue)
	if err != nil || !present || token != tokenValue {
		t.Fatalf("valid header = (%q, %v, %v)", token, present, err)
	}
	invalid := []string{"Basic abc", "Bearer short", "Bearer " + tokenValue + " extra", "Bearer " + strings.Repeat("a", 42) + "!"}
	for _, header := range invalid {
		if _, present, err := ParseBearerHeader(header); !present || !errors.Is(err, ErrInvalidToken) {
			t.Errorf("ParseBearerHeader(%q) = present %v, error %v", header, present, err)
		}
	}
	if got, want := HashAccessToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"; got != want {
		t.Fatalf("HashAccessToken() = %q, want %q", got, want)
	}
}

func TestCapabilityMatchingAndScope(t *testing.T) {
	principal := Principal{
		AccountID: "101", SessionID: "1", SessionScope: ScopeAccount,
		PlatformAccess: true, NetworkAccess: true, SiteAccess: map[string]bool{"11": true},
		Platform: PermissionSet{Grants: []string{"system.health.read"}},
		Network:  PermissionSet{Grants: []string{"profiles.*", "content.read"}, Denies: []string{"profiles.delete"}},
		Sites:    map[string]PermissionSet{"11": {Grants: []string{"appearance.read"}}},
	}
	tests := []struct {
		capability string
		scope      Scope
		siteID     string
		want       bool
	}{
		{"system.health.read", ScopePlatform, "", true},
		{"content.read", ScopeNetwork, "", true},
		{"profiles.read", ScopeNetwork, "", true},
		{"profiles.delete", ScopeNetwork, "", false},
		{"appearance.read", ScopeSite, "11", true},
		{"appearance.read", ScopeSite, "12", false},
		{"profiles", ScopeNetwork, "", false},
	}
	for _, test := range tests {
		if got := principal.HasCapability(test.capability, test.scope, test.siteID); got != test.want {
			t.Errorf("HasCapability(%q, %q, %q) = %v, want %v", test.capability, test.scope, test.siteID, got, test.want)
		}
	}

}

func TestApplyAdminScopePreservesSiteReadOnlyBoundary(t *testing.T) {
	tenant := tenantFixture()
	siteAdmin := Principal{
		AccountID: "101", SessionID: "1", SessionScope: ScopeAccount,
		SiteAccess: map[string]bool{"11": true},
	}
	updated, err := ApplyAdminScope(tenant, siteAdmin, ScopeSite)
	if err != nil {
		t.Fatalf("ApplyAdminScope(site) error = %v", err)
	}
	if updated.AccountID != "101" || updated.Scope != "site" {
		t.Fatalf("updated tenant = %#v", updated)
	}
	if _, err := ApplyAdminScope(tenant, siteAdmin, ScopeNetwork); !errors.Is(err, ErrForbidden) {
		t.Fatalf("Site admin Network elevation error = %v, want ErrForbidden", err)
	}
}

func TestAuthenticationAndAuthorizationHTTPResponses(t *testing.T) {
	t.Run("requires authentication", func(t *testing.T) {
		app := fiber.New()
		app.Get("/", RequireAuthenticated(), func(c fiber.Ctx) error { return c.SendStatus(http.StatusOK) })
		response, err := app.Test(httptest.NewRequest(http.MethodGet, "/", nil))
		if err != nil || response.StatusCode != http.StatusUnauthorized {
			t.Fatalf("status = %v, err = %v", response.StatusCode, err)
		}
		if response.Header.Get("WWW-Authenticate") == "" {
			t.Fatal("401 response omitted WWW-Authenticate")
		}
	})

	t.Run("forbids missing capability", func(t *testing.T) {
		app := fiber.New()
		app.Use(withLocals(Principal{
			AccountID: "101", SessionID: "1", SessionScope: ScopeAccount, NetworkAccess: true,
			Network: PermissionSet{Grants: []string{"profiles.read"}},
		}, tenantFixture()))
		app.Get("/", RequireCapability("profiles.write"), func(c fiber.Ctx) error { return c.SendStatus(http.StatusOK) })
		response, err := app.Test(httptest.NewRequest(http.MethodGet, "/", nil))
		if err != nil || response.StatusCode != http.StatusForbidden {
			t.Fatalf("status = %v, err = %v", response.StatusCode, err)
		}
	})

	t.Run("admin scope middleware updates tenant", func(t *testing.T) {
		app := fiber.New()
		app.Use(withLocals(Principal{
			AccountID: "101", SessionID: "1", SessionScope: ScopeAccount, NetworkAccess: true,
		}, tenantFixture()))
		app.Get("/", WithAdminScope(ScopeNetwork), func(c fiber.Ctx) error {
			tenant := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
			return c.SendString(tenant.Scope + ":" + tenant.AccountID)
		})
		response, err := app.Test(httptest.NewRequest(http.MethodGet, "/", nil))
		if err != nil || response.StatusCode != http.StatusOK {
			t.Fatalf("status = %v, err = %v", response.StatusCode, err)
		}
		body := make([]byte, response.ContentLength)
		_, _ = response.Body.Read(body)
		if string(body) != "network:101" {
			t.Fatalf("body = %q", body)
		}
	})
}

func TestOptionalBearer(t *testing.T) {
	t.Run("anonymous request continues", func(t *testing.T) {
		app := fiber.New()
		app.Use(OptionalBearer(nil))
		app.Get("/", func(c fiber.Ctx) error { return c.SendStatus(http.StatusNoContent) })
		response, err := app.Test(httptest.NewRequest(http.MethodGet, "/", nil))
		if err != nil || response.StatusCode != http.StatusNoContent {
			t.Fatalf("status = %v, err = %v", response.StatusCode, err)
		}
	})

	t.Run("malformed credential is rejected", func(t *testing.T) {
		app := fiber.New()
		app.Use(OptionalBearer(nil))
		app.Get("/", func(c fiber.Ctx) error { return c.SendStatus(http.StatusNoContent) })
		request := httptest.NewRequest(http.MethodGet, "/", nil)
		request.Header.Set("Authorization", "Bearer short")
		response, err := app.Test(request)
		if err != nil || response.StatusCode != http.StatusUnauthorized {
			t.Fatalf("status = %v, err = %v", response.StatusCode, err)
		}
	})

	t.Run("valid credential attaches principal", func(t *testing.T) {
		principal := Principal{AccountID: "101", SessionID: "1", SessionScope: ScopeAccount}
		app := fiber.New()
		app.Use(func(c fiber.Ctx) error {
			c.Locals(tenancy.LocalKey, tenantFixture())
			return c.Next()
		})
		app.Use(OptionalBearer(fakeAuthenticator{principal: principal}))
		app.Get("/", RequireAuthenticated(), func(c fiber.Ctx) error { return c.SendStatus(http.StatusNoContent) })
		request := httptest.NewRequest(http.MethodGet, "/", nil)
		request.Header.Set("Authorization", "Bearer "+strings.Repeat("a", minimumBearerLength))
		response, err := app.Test(request)
		if err != nil || response.StatusCode != http.StatusNoContent {
			t.Fatalf("status = %v, err = %v", response.StatusCode, err)
		}
	})

	t.Run("expired browser cookie continues anonymously", func(t *testing.T) {
		app := fiber.New()
		app.Use(func(c fiber.Ctx) error {
			c.Locals(tenancy.LocalKey, tenantFixture())
			return c.Next()
		})
		app.Use(OptionalBearer(fakeAuthenticator{err: ErrInvalidToken}))
		app.Get("/", func(c fiber.Ctx) error { return c.SendStatus(http.StatusNoContent) })
		request := httptest.NewRequest(http.MethodGet, "/", nil)
		request.AddCookie(&http.Cookie{Name: SessionCookieName, Value: strings.Repeat("a", minimumBearerLength)})
		response, err := app.Test(request)
		if err != nil || response.StatusCode != http.StatusNoContent {
			t.Fatalf("status = %v, err = %v", response.StatusCode, err)
		}
	})

	t.Run("invalid explicit bearer remains rejected", func(t *testing.T) {
		app := fiber.New()
		app.Use(func(c fiber.Ctx) error {
			c.Locals(tenancy.LocalKey, tenantFixture())
			return c.Next()
		})
		app.Use(OptionalBearer(fakeAuthenticator{err: ErrInvalidToken}))
		app.Get("/", func(c fiber.Ctx) error { return c.SendStatus(http.StatusNoContent) })
		request := httptest.NewRequest(http.MethodGet, "/", nil)
		request.Header.Set("Authorization", "Bearer "+strings.Repeat("a", minimumBearerLength))
		response, err := app.Test(request)
		if err != nil || response.StatusCode != http.StatusUnauthorized {
			t.Fatalf("status = %v, err = %v", response.StatusCode, err)
		}
	})
}

type fakeAuthenticator struct {
	principal Principal
	err       error
}

func (f fakeAuthenticator) Authenticate(context.Context, tenancy.TenantContext, string) (Principal, error) {
	return f.principal, f.err
}

func withLocals(principal Principal, tenant tenancy.TenantContext) fiber.Handler {
	return func(c fiber.Ctx) error {
		c.Locals(PrincipalLocalKey, principal)
		c.Locals(tenancy.LocalKey, tenant)
		return c.Next()
	}
}

func tenantFixture() tenancy.TenantContext {
	return tenancy.TenantContext{NetworkID: "1", SiteID: "11", Domain: "localhost", Scope: "site"}
}

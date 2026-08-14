package settings

import (
	"context"
	"errors"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

type roleAuthority interface {
	Allowed(context.Context, roles.Actor, roles.Scope, string, roles.Action) (bool, error)
}

func Register(app *fiber.App, service *Service, roleService roleAuthority) {
	network := app.Group("/api/v1/admin/network", auth.RequireAuthenticated, requireSettingsCapability(roleService, roles.ScopeNetwork))
	network.Get("/settings", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := service.GetNetwork(c.Context(), tenant)
		return settingsResult(c, value, err)
	})
	network.Put("/settings", func(c fiber.Ctx) error {
		var input UpdateNetworkSettings
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return settingsBadRequest(c, "invalid_request", "The request body is invalid.")
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := service.UpdateNetwork(c.Context(), tenant, input)
		return settingsResult(c, value, err)
	})
	site := app.Group("/api/v1/admin/site", auth.RequireAuthenticated, requireSettingsCapability(roleService, roles.ScopeSite))
	site.Get("/settings/permalinks", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := service.GetSitePermalinks(c.Context(), tenant)
		return settingsResult(c, value, err)
	})
	site.Put("/settings/permalinks", func(c fiber.Ctx) error {
		var input UpdateSitePermalinkSettings
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return settingsBadRequest(c, "invalid_request", "The request body is invalid.")
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := service.UpdateSitePermalinks(c.Context(), tenant, input)
		return settingsResult(c, value, err)
	})
	site.Get("/settings", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := service.GetSite(c.Context(), tenant)
		return settingsResult(c, value, err)
	})
	site.Put("/settings", func(c fiber.Ctx) error {
		var input UpdateSiteSettings
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return settingsBadRequest(c, "invalid_request", "The request body is invalid.")
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := service.UpdateSite(c.Context(), tenant, input)
		return settingsResult(c, value, err)
	})
}

func requireSettingsCapability(service roleAuthority, scopeType roles.ScopeType) fiber.Handler {
	return func(c fiber.Ctx) error {
		user, ok := auth.UserFromContext(c)
		tenant, tenantOK := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		if !ok || !tenantOK || !tenant.Valid() {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": fiber.Map{"code": "settings_forbidden", "message": "You cannot manage these settings."}})
		}
		if user.PlatformAdmin || user.NetworkRole == "administrator" {
			return c.Next()
		}
		if service == nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{"code": "settings_unavailable", "message": "Settings are temporarily unavailable."}})
		}
		scope := roles.Scope{ScopeType: scopeType, NetworkID: tenant.NetworkID}
		if scopeType == roles.ScopeSite {
			scope.SiteID = tenant.SiteID
		}
		allowed, err := service.Allowed(c.Context(), roles.Actor{UserID: user.ID, NetworkID: tenant.NetworkID}, scope, "core.settings", roles.Action("manage"))
		if err != nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{"code": "settings_unavailable", "message": "Settings are temporarily unavailable."}})
		}
		if !allowed {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": fiber.Map{"code": "settings_forbidden", "message": "You cannot manage these settings."}})
		}
		return c.Next()
	}
}

func settingsResult(c fiber.Ctx, value any, err error) error {
	if err == nil {
		return c.JSON(value)
	}
	if errors.Is(err, ErrInvalidInput) {
		return settingsBadRequest(c, "invalid_input", "Check the settings values and try again.")
	}
	if errors.Is(err, ErrRevisionConflict) {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": fiber.Map{
			"code": "settings_changed", "message": "These settings changed after you opened them. Reload and try again.",
		}})
	}
	return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
		"code": "settings_unavailable", "message": "Settings are temporarily unavailable.",
	}})
}

func settingsBadRequest(c fiber.Ctx, code, message string) error {
	return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": fiber.Map{
		"code": code, "message": message,
	}})
}

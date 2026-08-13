package admin

import (
	"errors"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/database"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/settings"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func Register(app *fiber.App, repository *Repository, databaseService *database.Service, settingsService *settings.Service, roleService *roles.Service) {
	app.Get("/api/v1/admin/environment", auth.RequireAuthenticated, func(c fiber.Ctx) error {
		user, _ := auth.UserFromContext(c)
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		configuredPlatformURL, err := settingsService.PlatformURL(c.Context())
		if err != nil {
			return result(c, nil, err)
		}
		siteSettings, err := settingsService.GetSite(c.Context(), tenant)
		if err != nil {
			return result(c, nil, err)
		}
		platformSite := configuredPlatformURL != nil && *configuredPlatformURL == tenant.URL
		siteAdmin, err := roleService.IsSiteAdministrator(c.Context(), roles.Actor{UserID: user.ID, NetworkID: tenant.NetworkID, PlatformAdmin: user.PlatformAdmin, NetworkAdmin: user.NetworkRole == "administrator"}, roles.Scope{ScopeType: roles.ScopeSite, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID})
		if err != nil {
			return result(c, nil, err)
		}
		var platformURL *string
		// Platform administrators need the canonical Platform Site while working
		// on any authorized Site so the shared My Networks toolbar can place its
		// Platform Admin child under the one owning Network. The value remains
		// absent for every lower-authority principal.
		if user.PlatformAdmin {
			platformURL = configuredPlatformURL
		}
		return c.JSON(fiber.Map{
			"user":           user,
			"network_id":     tenant.NetworkID,
			"network_name":   tenant.NetworkName,
			"site_id":        tenant.SiteID,
			"site_name":      tenant.SiteName,
			"site_url":       tenant.URL,
			"site_icon_url":  siteSettings.IconURL,
			"platform_url":   platformURL,
			"platform_admin": user.PlatformAdmin,
			"network_admin":  user.PlatformAdmin || user.NetworkRole == "administrator",
			"site_admin":     siteAdmin,
			"platform_site":  user.PlatformAdmin && platformSite,
		})
	})
	platform := app.Group("/api/v1/admin/platform", auth.RequirePlatformAdmin)
	platform.Get("/dashboard", func(c fiber.Ctx) error {
		value, err := repository.Dashboard(c.Context(), platformTenant(c))
		return result(c, value, err)
	})
	platform.Get("/networks", func(c fiber.Ctx) error {
		value, err := repository.Networks(c.Context(), platformTenant(c), ListInput{
			Limit: queryInt(c, "limit"), Offset: queryInt(c, "offset"), Search: c.Query("search"),
		})
		return result(c, value, err)
	})
	platform.Post("/networks", func(c fiber.Ctx) error {
		var input CreateNetwork
		if httpinput.DecodeJSON(c.Body(), &input) != nil {
			return badRequest(c)
		}
		value, err := repository.CreateNetwork(c.Context(), platformTenant(c), input)
		if err != nil {
			return result(c, value, err)
		}
		return c.Status(201).JSON(value)
	})
	platform.Get("/sites", func(c fiber.Ctx) error {
		value, err := repository.Sites(c.Context(), platformTenant(c), ListInput{
			Limit: queryInt(c, "limit"), Offset: queryInt(c, "offset"), Search: c.Query("search"),
			NetworkID: c.Query("network_id"),
		})
		return result(c, value, err)
	})
	platform.Post("/sites", func(c fiber.Ctx) error {
		var input CreateSite
		if httpinput.DecodeJSON(c.Body(), &input) != nil {
			return badRequest(c)
		}
		value, err := repository.CreateSite(c.Context(), platformTenant(c), input)
		if err != nil {
			return result(c, value, err)
		}
		return c.Status(201).JSON(value)
	})
	platform.Patch("/sites/:siteId", func(c fiber.Ctx) error {
		var input UpdateSite
		if httpinput.DecodeJSON(c.Body(), &input) != nil {
			return badRequest(c)
		}
		return result(c, fiber.Map{"id": c.Params("siteId")}, repository.UpdateSite(c.Context(), platformTenant(c), c.Params("siteId"), input))
	})
	platform.Delete("/sites/:siteId", func(c fiber.Ctx) error {
		err := repository.DeleteSite(c.Context(), platformTenant(c), c.Params("siteId"), "")
		if err != nil {
			return result(c, Resource{}, err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
	networkSites := app.Group("/api/v1/admin/network/sites", auth.RequireNetworkAdmin)
	networkSites.Get("", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := repository.NetworkSites(c.Context(), tenant, ListInput{
			Limit: queryInt(c, "limit"), Offset: queryInt(c, "offset"), Search: c.Query("search"),
		})
		return result(c, value, err)
	})
	networkSites.Post("", func(c fiber.Ctx) error {
		var input CreateNetworkSite
		if httpinput.DecodeJSON(c.Body(), &input) != nil {
			return badRequest(c)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := repository.CreateNetworkSite(c.Context(), tenant, input)
		if err != nil {
			return result(c, value, err)
		}
		return c.Status(fiber.StatusCreated).JSON(value)
	})
	networkSites.Patch("/:siteId", func(c fiber.Ctx) error {
		var input UpdateNetworkSite
		if httpinput.DecodeJSON(c.Body(), &input) != nil {
			return badRequest(c)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		err := repository.UpdateNetworkSite(c.Context(), tenant, c.Params("siteId"), input)
		return result(c, Resource{ID: c.Params("siteId")}, err)
	})
	networkSites.Delete("/:siteId", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		err := repository.DeleteSite(c.Context(), tenant, c.Params("siteId"), tenant.NetworkID)
		if err != nil {
			return result(c, Resource{}, err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
	platform.Get("/database", func(c fiber.Ctx) error {
		value, err := databaseService.GetReport(c.Context(), platformTenant(c), database.Input{MigrationLimit: queryInt(c, "migration_limit"), MigrationOffset: queryInt(c, "migration_offset"), TableLimit: queryInt(c, "table_limit"), TableOffset: queryInt(c, "table_offset")})
		return result(c, value, err)
	})
	platform.Get("/database/tables/:table", func(c fiber.Ctx) error {
		value, err := databaseService.GetTable(c.Context(), platformTenant(c), c.Params("table"), database.TableInput{Limit: queryInt(c, "limit"), Offset: queryInt(c, "offset")})
		return result(c, value, err)
	})
	platform.Post("/database/query", func(c fiber.Ctx) error {
		var input database.QueryInput
		if httpinput.DecodeJSON(c.Body(), &input) != nil {
			return badRequest(c)
		}
		value, err := databaseService.Execute(c.Context(), platformTenant(c), input)
		return result(c, value, err)
	})
}

func platformTenant(c fiber.Ctx) tenancy.TenantContext {
	user, _ := auth.UserFromContext(c)
	return tenancy.TenantContext{Scope: "platform", UserID: user.ID}
}
func queryInt(c fiber.Ctx, key string) int { value, _ := strconv.Atoi(c.Query(key)); return value }
func badRequest(c fiber.Ctx) error {
	return c.Status(400).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_request", "message": "The request body is invalid."}})
}
func result(c fiber.Ctx, value any, err error) error {
	if err == nil {
		return c.JSON(value)
	}
	status := 503
	code := "operation_unavailable"
	message := "The operation is temporarily unavailable."
	if errors.Is(err, database.ErrInvalidInput) || errors.Is(err, ErrInvalidInput) {
		status = 400
		code = "invalid_input"
		message = "Check the submitted values and try again."
	} else if errors.Is(err, pgx.ErrNoRows) {
		status = 404
		code = "not_found"
		message = "The requested resource was not found."
	} else {
		var databaseError *pgconn.PgError
		if errors.As(err, &databaseError) {
			switch {
			case databaseError.Code == "23505":
				status = 409
				code = "conflict"
				message = "The requested value conflicts with an existing resource."
			case strings.HasPrefix(databaseError.Code, "22"),
				databaseError.Code == "23502",
				databaseError.Code == "23503",
				databaseError.Code == "23514":
				status = 400
				code = "invalid_input"
				message = "The request conflicts with the current data constraints."
			}
		}
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

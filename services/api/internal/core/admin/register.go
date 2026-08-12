package admin

import (
	"errors"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/database"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/settings"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func Register(app *fiber.App, repository *Repository, databaseService *database.Service, settingsService *settings.Service) {
	app.Get("/api/v1/admin/environment", auth.RequireAuthenticated, func(c fiber.Ctx) error {
		user, _ := auth.UserFromContext(c)
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		platformSettings, err := settingsService.Get(c.Context())
		if err != nil {
			return result(c, nil, err)
		}
		platformSite := platformSettings.PlatformURL != nil && *platformSettings.PlatformURL == tenant.URL
		var platformURL *string
		if user.PlatformAdmin && platformSite {
			platformURL = platformSettings.PlatformURL
		}
		return c.JSON(fiber.Map{
			"user": user,
			"network_id": tenant.NetworkID,
			"network_name": tenant.NetworkName,
			"site_id": tenant.SiteID,
			"site_name": tenant.SiteName,
			"site_url": tenant.URL,
			"platform_url": platformURL,
			"platform_admin": user.PlatformAdmin,
			"network_admin": user.PlatformAdmin || user.NetworkRole == "administrator",
			"platform_site": user.PlatformAdmin && platformSite,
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
	platform.Patch("/networks/:networkId/primary-site", func(c fiber.Ctx) error {
		var input struct {
			SiteID string `json:"site_id"`
		}
		if httpinput.DecodeJSON(c.Body(), &input) != nil {
			return badRequest(c)
		}
		if input.SiteID == "" {
			return badRequest(c)
		}
		err := repository.SetPrimarySite(c.Context(), platformTenant(c), c.Params("networkId"), input.SiteID)
		return result(c, fiber.Map{"network_id": c.Params("networkId"), "primary_site_id": input.SiteID}, err)
	})
	platform.Delete("/networks/:networkId/primary-site", func(c fiber.Ctx) error {
		err := repository.SetPrimarySite(c.Context(), platformTenant(c), c.Params("networkId"), "")
		return result(c, fiber.Map{"network_id": c.Params("networkId")}, err)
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

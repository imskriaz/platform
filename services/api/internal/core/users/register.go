package users

import (
	"errors"
	"strconv"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
)

func Register(app *fiber.App, repository *Repository, roleService *roles.Service) {
	app.Get("/api/v1/users", auth.RequireAuthenticated, roles.RequireCapability(roleService, "core.directory", roles.ActionRead), func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		items, err := repository.List(c.Context(), tenant, pagination.Input{Limit: limit, Offset: offset})
		if err != nil {
			return unavailable(c)
		}
		return c.JSON(items)
	})

	platform := app.Group("/api/v1/admin/platform/users", auth.RequirePlatformAdmin)
	platform.Get("", func(c fiber.Ctx) error {
		input, err := adminPagination(c)
		if err != nil {
			return adminResult(c, nil, err)
		}
		value, err := repository.ListPlatform(c.Context(), input, c.Query("search"))
		return adminResult(c, value, err)
	})
	platform.Get("/:userId", func(c fiber.Ctx) error {
		value, err := repository.GetPlatform(c.Context(), c.Params("userId"))
		return adminResult(c, value, err)
	})

	network := app.Group("/api/v1/admin/network/users", auth.RequireNetworkAdmin)
	network.Get("", func(c fiber.Ctx) error {
		input, err := adminPagination(c)
		if err != nil {
			return adminResult(c, nil, err)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := repository.ListNetworkAdmin(c.Context(), tenant, input, c.Query("search"))
		return adminResult(c, value, err)
	})
	network.Get("/:userId", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := repository.GetNetworkAdmin(c.Context(), tenant, c.Params("userId"))
		return adminResult(c, value, err)
	})
}

func queryInt(c fiber.Ctx, key string) int {
	value, _ := strconv.Atoi(c.Query(key))
	return value
}

func adminPagination(c fiber.Ctx) (pagination.Input, error) {
	input := pagination.Input{Limit: 100}
	if raw := c.Query("limit"); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 1 || value > 200 {
			return pagination.Input{}, ErrInvalidInput
		}
		input.Limit = value
	}
	if raw := c.Query("offset"); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 0 {
			return pagination.Input{}, ErrInvalidInput
		}
		input.Offset = value
	}
	return input, nil
}

func adminResult(c fiber.Ctx, value any, err error) error {
	if err == nil {
		return c.JSON(value)
	}
	if errors.Is(err, ErrInvalidInput) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": fiber.Map{
			"code": "invalid_input", "message": "Check the requested user and try again.",
		}})
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": fiber.Map{
			"code": "not_found", "message": "The requested user was not found.",
		}})
	}
	return unavailable(c)
}

func unavailable(c fiber.Ctx) error {
	return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
		"code": "users_unavailable", "message": "Users are temporarily unavailable.",
	}})
}

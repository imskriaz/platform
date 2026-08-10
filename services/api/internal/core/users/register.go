package users

import (
	"strconv"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

func Register(app *fiber.App, repository *Repository) {
	app.Get("/api/v1/users", auth.RequireAuthenticated, func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		items, err := repository.List(c.Context(), tenant, pagination.Input{Limit: limit, Offset: offset})
		if err != nil {
			return unavailable(c)
		}
		return c.JSON(items)
	})
}

func unavailable(c fiber.Ctx) error {
	return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
		"code": "users_unavailable", "message": "Users are temporarily unavailable.",
	}})
}

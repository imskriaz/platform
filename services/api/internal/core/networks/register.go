package networks

import (
	"strconv"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

func Register(app *fiber.App, repository *Repository) {
	app.Get("/api/v1/networks", auth.RequireAuthenticated, func(c fiber.Ctx) error {
		user, _ := auth.UserFromContext(c)
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		page, err := repository.List(
			c.Context(),
			tenant,
			user,
			pagination.Input{Limit: limit, Offset: offset},
		)
		if err != nil {
			return c.Status(503).JSON(fiber.Map{"error": fiber.Map{
				"code": "networks_unavailable", "message": "Networks are temporarily unavailable.",
			}})
		}
		return c.JSON(page)
	})
}

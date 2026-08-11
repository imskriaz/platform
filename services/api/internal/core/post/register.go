package post

import (
	"errors"
	"strconv"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgconn"
)

func Register(app *fiber.App, repository *Repository) {
	app.Get("/api/v1/posts", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, ok := auth.UserFromContext(c)
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		items, err := repository.List(
			c.Context(),
			tenant,
			ok && (user.PlatformAdmin || user.NetworkRole == "administrator"),
			pagination.Input{Limit: limit, Offset: offset},
		)
		if err != nil {
			return unavailable(c)
		}
		return c.JSON(items)
	})
	app.Post("/api/v1/posts", auth.RequireNetworkAdmin, func(c fiber.Ctx) error {
		var input CreateInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_request", "message": "The request body is invalid."}})
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := repository.Create(c.Context(), tenant, user.ID, input)
		if err != nil {
			if errors.Is(err, ErrInvalidInput) {
				return c.Status(400).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_input", "message": "Check the post details and try again."}})
			}
			var databaseError *pgconn.PgError
			if errors.As(err, &databaseError) && databaseError.Code == "23505" {
				return c.Status(409).JSON(fiber.Map{"error": fiber.Map{"code": "conflict", "message": "A post with this slug already exists."}})
			}
			return unavailable(c)
		}
		return c.Status(201).JSON(item)
	})
}
func unavailable(c fiber.Ctx) error {
	return c.Status(503).JSON(fiber.Map{"error": fiber.Map{"code": "posts_unavailable", "message": "Posts are temporarily unavailable."}})
}

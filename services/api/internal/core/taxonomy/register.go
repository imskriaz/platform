package taxonomy

import (
	"errors"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgconn"
)

func Register(app *fiber.App, service *Service) {
	admin := app.Group("/api/v1/admin/terms", auth.RequireAuthenticated)
	admin.Get("", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		page, err := service.List(c.Context(), tenant, user, ListInput{
			Taxonomy: c.Query("taxonomy"), Status: c.Query("status"), Search: c.Query("search"), Limit: limit, Offset: offset,
		})
		if err != nil {
			return taxonomyError(c, err)
		}
		return c.JSON(page)
	})
	admin.Post("", func(c fiber.Ctx) error {
		var input CreateInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return taxonomyError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := service.Create(c.Context(), tenant, user, input)
		if err != nil {
			return taxonomyError(c, err)
		}
		return c.Status(fiber.StatusCreated).JSON(item)
	})
	admin.Get("/:termId", func(c fiber.Ctx) error {
		if !validID(c.Params("termId")) {
			return taxonomyError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := service.Get(c.Context(), tenant, user, c.Params("termId"))
		if err != nil {
			return taxonomyError(c, err)
		}
		return c.JSON(item)
	})
	admin.Put("/:termId", func(c fiber.Ctx) error {
		if !validID(c.Params("termId")) {
			return taxonomyError(c, ErrInvalidInput)
		}
		var input UpdateInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return taxonomyError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := service.Update(c.Context(), tenant, user, c.Params("termId"), input)
		if err != nil {
			return taxonomyError(c, err)
		}
		return c.JSON(item)
	})
	admin.Delete("/:termId", func(c fiber.Ctx) error {
		if !validID(c.Params("termId")) {
			return taxonomyError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		if err := service.Delete(c.Context(), tenant, user, c.Params("termId"), strings.TrimSpace(c.Query("revision"))); err != nil {
			return taxonomyError(c, err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})

	assignments := app.Group("/api/v1/admin/posts/:postId/terms", auth.RequireAuthenticated)
	assignments.Get("", func(c fiber.Ctx) error {
		if !validID(c.Params("postId")) {
			return taxonomyError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := service.Assignment(c.Context(), tenant, user, c.Params("postId"), strings.TrimSpace(c.Query("taxonomy")))
		if err != nil {
			return taxonomyError(c, err)
		}
		return c.JSON(item)
	})
	assignments.Put("", func(c fiber.Ctx) error {
		if !validID(c.Params("postId")) {
			return taxonomyError(c, ErrInvalidInput)
		}
		var input ReplaceAssignmentInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return taxonomyError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := service.ReplaceAssignment(c.Context(), tenant, user, c.Params("postId"), input)
		if err != nil {
			return taxonomyError(c, err)
		}
		return c.JSON(item)
	})
}

func taxonomyError(c fiber.Ctx, err error) error {
	status, code, message := fiber.StatusServiceUnavailable, "taxonomy_unavailable", "Categories and tags are temporarily unavailable."
	var databaseError *pgconn.PgError
	switch {
	case errors.Is(err, ErrInvalidInput):
		status, code, message = fiber.StatusBadRequest, "invalid_term", "Check the category or tag details and try again."
	case errors.Is(err, ErrForbidden):
		status, code, message = fiber.StatusForbidden, "taxonomy_capability_required", "You do not have access to this category or tag action."
	case errors.Is(err, ErrNotFound):
		status, code, message = fiber.StatusNotFound, "term_not_found", "This category or tag could not be found."
	case errors.Is(err, ErrConflict):
		status, code, message = fiber.StatusConflict, "taxonomy_changed", "Categories or tags changed after you opened them. Reload and try again."
	case errors.Is(err, ErrInUse):
		status, code, message = fiber.StatusConflict, "term_has_children", "Move or delete the child categories first."
	case errors.As(err, &databaseError) && databaseError.Code == "23505":
		status, code, message = fiber.StatusConflict, "term_slug_conflict", "This address is already used by another category or tag."
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

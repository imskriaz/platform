package post

import (
	"errors"
	"log"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgconn"
)

func Register(app *fiber.App, service *Service) {
	app.Get("/api/v1/posts", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		items, err := service.ListPublished(c.Context(), tenant, pagination.Input{Limit: limit, Offset: offset})
		if err != nil {
			return postError(c, err)
		}
		return c.JSON(items)
	})

	admin := app.Group("/api/v1/admin/posts", auth.RequireAuthenticated)
	app.Get("/api/v1/admin/post-types", auth.RequireAuthenticated, func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		items, err := service.ListTypes(c.Context(), tenant, user)
		if err != nil {
			return postError(c, err)
		}
		return c.JSON(fiber.Map{"items": items})
	})
	admin.Get("", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		items, err := service.ListAdmin(c.Context(), tenant, user, ListInput{
			PostType: c.Query("post_type"), Status: c.Query("status"), Search: c.Query("search"), Limit: limit, Offset: offset,
		})
		if err != nil {
			return postError(c, err)
		}
		return c.JSON(items)
	})
	admin.Post("", func(c fiber.Ctx) error {
		var input CreateInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return postError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := service.Create(c.Context(), tenant, user, input)
		if err != nil {
			return postError(c, err)
		}
		return c.Status(fiber.StatusCreated).JSON(item)
	})
	admin.Get("/editor-options", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		limit, _ := strconv.Atoi(c.Query("limit"))
		value, err := service.EditorOptions(c.Context(), tenant, user, EditorOptionsInput{
			PostType: c.Query("post_type"), Locale: c.Query("locale"), Search: c.Query("search"),
			ExcludePostID: c.Query("exclude_post_id"), Limit: limit,
		})
		if err != nil {
			return postError(c, err)
		}
		return c.JSON(value)
	})
	admin.Get("/:postId", func(c fiber.Ctx) error {
		if !validPostID(c.Params("postId")) {
			return postError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := service.Get(c.Context(), tenant, user, c.Params("postId"))
		if err != nil {
			return postError(c, err)
		}
		return c.JSON(item)
	})
	admin.Put("/:postId", func(c fiber.Ctx) error {
		if !validPostID(c.Params("postId")) {
			return postError(c, ErrInvalidInput)
		}
		var input UpdateInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return postError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		item, err := service.Update(c.Context(), tenant, user, c.Params("postId"), input)
		if err != nil {
			return postError(c, err)
		}
		return c.JSON(item)
	})
	admin.Delete("/:postId", func(c fiber.Ctx) error {
		if !validPostID(c.Params("postId")) {
			return postError(c, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		user, _ := auth.UserFromContext(c)
		if err := service.Delete(c.Context(), tenant, user, c.Params("postId"), strings.TrimSpace(c.Query("revision"))); err != nil {
			return postError(c, err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
}

func validPostID(value string) bool {
	id, err := strconv.ParseInt(value, 10, 64)
	return err == nil && id > 0
}

func postError(c fiber.Ctx, err error) error {
	status, code, message := fiber.StatusServiceUnavailable, "posts_unavailable", "Content is temporarily unavailable."
	var databaseError *pgconn.PgError
	switch {
	case errors.Is(err, ErrInvalidInput):
		status, code, message = fiber.StatusBadRequest, "invalid_post", "Check the content details and try again."
	case errors.Is(err, ErrForbidden):
		status, code, message = fiber.StatusForbidden, "post_capability_required", "You do not have access to this content action."
	case errors.Is(err, ErrNotFound):
		status, code, message = fiber.StatusNotFound, "post_not_found", "This content could not be found."
	case errors.Is(err, ErrConflict):
		status, code, message = fiber.StatusConflict, "post_changed", "This content changed after you opened it. Reload it and try again."
	case errors.As(err, &databaseError) && databaseError.Code == "23505":
		status, code, message = fiber.StatusConflict, "post_slug_conflict", "This address is already used by another item."
	}
	if status == fiber.StatusServiceUnavailable {
		log.Printf("post request failed: %v", err)
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

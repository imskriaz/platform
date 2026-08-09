package main

import (
	"errors"
	"log"

	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/profiles"
	"github.com/gofiber/fiber/v3"
)

func registerProfileAdminRoutes(app *fiber.App, service *profiles.Service) {
	network := app.Group("/api/v1/admin/network/:networkId/profile-schema",
		authz.WithAdminScope(authz.ScopeNetwork), requireAdminRouteScope(false),
		authz.RequireCapability(authz.PermissionProfileNetworkManage))

	network.Get("/draft", func(c fiber.Ctx) error {
		result, err := service.GetNetworkDraft(c.Context(), adminTenant(c))
		return profileResult(c, result, err)
	})
	network.Post("/draft", func(c fiber.Ctx) error {
		var input profiles.NetworkDraftInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		input.CorrelationID = c.GetRespHeader("X-Request-ID")
		result, err := service.CreateNetworkDraft(c.Context(), adminTenant(c), input)
		if err != nil {
			return profileResult(c, result, err)
		}
		return c.Status(fiber.StatusCreated).JSON(result)
	})
	network.Put("/draft/:bindingId", func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("bindingId")) {
			return adminBadRequest(c, "bindingId must be a positive integer.")
		}
		var input profiles.NetworkDraftInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		input.CorrelationID = c.GetRespHeader("X-Request-ID")
		result, err := service.UpdateNetworkDraft(c.Context(), adminTenant(c), c.Params("bindingId"), input)
		return profileResult(c, result, err)
	})
	network.Get("/preview", func(c fiber.Ctx) error {
		result, err := service.PreviewNetworkDraft(c.Context(), adminTenant(c))
		return profileResult(c, result, err)
	})
	network.Post("/draft/:bindingId/publish", func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("bindingId")) {
			return adminBadRequest(c, "bindingId must be a positive integer.")
		}
		result, err := service.PublishNetworkDraft(c.Context(), adminTenant(c), c.Params("bindingId"), c.GetRespHeader("X-Request-ID"))
		return profileResult(c, result, err)
	})
}

func profileResult(c fiber.Ctx, result any, err error) error {
	if err == nil {
		return c.JSON(result)
	}
	status := fiber.StatusInternalServerError
	code := "profile_schema_operation_failed"
	message := "The profile configuration could not be completed."
	switch {
	case errors.Is(err, profiles.ErrInvalidDraft):
		status, code, message = fiber.StatusBadRequest, "invalid_profile_draft", err.Error()
	case errors.Is(err, profiles.ErrDraftNotFound):
		status, code, message = fiber.StatusNotFound, "profile_draft_not_found", "The profile draft is not available in this Network."
	case errors.Is(err, profiles.ErrSiteReadOnly), errors.Is(err, profiles.ErrNetworkScopeRequired):
		status, code, message = fiber.StatusForbidden, "profile_schema_read_only", "Profile configuration is managed at Network scope."
	case errors.Is(err, profiles.ErrConcurrentUpdate):
		status, code, message = fiber.StatusConflict, "profile_draft_conflict", "This draft changed elsewhere. Reload and compare before saving again."
	case errors.Is(err, profiles.ErrPlatformSchemaUnavailable):
		status, code, message = fiber.StatusConflict, "platform_profile_unavailable", "Publish the protected Platform profile base before creating a Network extension."
	}
	if status >= 500 {
		log.Printf("request %s failed: %v", c.GetRespHeader("X-Request-ID"), err)
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

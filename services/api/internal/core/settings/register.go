package settings

import (
	"errors"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/gofiber/fiber/v3"
)

func Register(app *fiber.App, service *Service) {
	platform := app.Group("/api/v1/admin/platform", auth.RequirePlatformAdmin)
	platform.Get("/settings", func(c fiber.Ctx) error {
		value, err := service.Get(c.Context())
		return settingsResult(c, value, err)
	})
	platform.Put("/settings", func(c fiber.Ctx) error {
		var input UpdatePlatformSettings
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return settingsBadRequest(c, "invalid_request", "The request body is invalid.")
		}
		value, err := service.Update(c.Context(), input)
		return settingsResult(c, value, err)
	})
}

func settingsResult(c fiber.Ctx, value PlatformSettings, err error) error {
	if err == nil {
		return c.JSON(value)
	}
	if errors.Is(err, ErrInvalidInput) {
		return settingsBadRequest(c, "invalid_input", "Enter an active root Site URL.")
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

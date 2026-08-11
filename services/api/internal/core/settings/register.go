package settings

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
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
		if err := decodeRequest(c.Body(), &input); err != nil {
			return settingsBadRequest(c, "invalid_request", "The request body is invalid.")
		}
		value, err := service.Update(c.Context(), input)
		return settingsResult(c, value, err)
	})
}

func decodeRequest(body []byte, target any) error {
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		return errors.New("request body must contain one JSON value")
	}
	return nil
}

func settingsResult(c fiber.Ctx, value PlatformSettings, err error) error {
	if err == nil {
		return c.JSON(value)
	}
	if errors.Is(err, ErrInvalidInput) {
		return settingsBadRequest(c, "invalid_input", err.Error())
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

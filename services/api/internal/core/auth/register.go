package auth

import (
	"errors"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

func Register(app *fiber.App, service *Service) {
	group := app.Group("/api/v1/auth", authNoStore)
	registerBrowserRoutes(group, service)
	group.Post("/otp/request", func(c fiber.Ctx) error {
		var input OTPRequest
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return invalidRequest(c)
		}
		result, err := service.RequestOTP(c.Context(), tenantContext(c), input.Email)
		if err != nil {
			return authError(c, err)
		}
		return c.JSON(result)
	})
	group.Post("/otp/verify", func(c fiber.Ctx) error {
		var input OTPVerify
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return invalidRequest(c)
		}
		result, err := service.VerifyOTP(c.Context(), tenantContext(c), input)
		if err != nil {
			return authError(c, err)
		}
		if input.ClientType == ClientTypeWeb && result.AccessToken != "" && result.ExpiresAt != nil {
			setSessionCookie(c, result.AccessToken, *result.ExpiresAt)
			result.AccessToken = ""
		}
		return c.JSON(result)
	})
	group.Get("/session", func(c fiber.Ctx) error {
		result, err := service.Session(c.Context(), tenantContext(c), SessionToken(c))
		if err != nil {
			return authError(c, err)
		}
		return c.JSON(result)
	})
	group.Post("/logout", func(c fiber.Ctx) error {
		if err := service.Logout(c.Context(), tenantContext(c), SessionToken(c)); err != nil {
			return authError(c, err)
		}
		clearSessionCookie(c)
		return c.SendStatus(fiber.StatusNoContent)
	})
}

func authNoStore(c fiber.Ctx) error {
	c.Set(fiber.HeaderCacheControl, "no-store")
	c.Set(fiber.HeaderPragma, "no-cache")
	return c.Next()
}

func setSessionCookie(c fiber.Ctx, token string, expiresAt time.Time) {
	c.Cookie(&fiber.Cookie{
		Name:     SessionCookieName,
		Value:    token,
		Path:     "/",
		Expires:  expiresAt,
		MaxAge:   int(time.Until(expiresAt).Seconds()),
		Secure:   secureBrowserRequest(c),
		HTTPOnly: true,
		SameSite: fiber.CookieSameSiteLaxMode,
	})
}

func clearSessionCookie(c fiber.Ctx) {
	c.Cookie(&fiber.Cookie{
		Name:     SessionCookieName,
		Value:    "",
		Path:     "/",
		Expires:  time.Unix(0, 0),
		MaxAge:   -1,
		Secure:   secureBrowserRequest(c),
		HTTPOnly: true,
		SameSite: fiber.CookieSameSiteLaxMode,
	})
}

func tenantContext(c fiber.Ctx) tenancy.TenantContext {
	tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	return tenant
}

func invalidRequest(c fiber.Ctx) error {
	return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": fiber.Map{
		"code": "invalid_request", "message": "The request body is invalid.",
	}})
}

func authError(c fiber.Ctx, err error) error {
	if errors.Is(err, ErrOTPRequestThrottled) {
		c.Set(fiber.HeaderRetryAfter, "60")
		return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{"error": fiber.Map{
			"code": "otp_request_throttled", "message": "Please wait before requesting another sign-in code.",
		}})
	}
	if errors.Is(err, ErrOTPRequestLimited) {
		c.Set(fiber.HeaderRetryAfter, "3600")
		return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{"error": fiber.Map{
			"code": "otp_request_limited", "message": "Please try requesting a sign-in code again later.",
		}})
	}
	if errors.Is(err, ErrInvalidCredentials) || errors.Is(err, ErrTooManyAttempts) {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": fiber.Map{
			"code": "invalid_credentials", "message": "The email or sign-in code is not valid.",
		}})
	}
	return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
		"code": "authentication_unavailable", "message": "Authentication is temporarily unavailable.",
	}})
}

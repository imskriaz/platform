package main

import (
	"errors"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/authn"
	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/gofiber/fiber/v3"
)

// registerAuthRoutes exposes the central passwordless sign-in and the
// single-use handoff that establishes a first-party session on each Site host.
func registerAuthRoutes(app *fiber.App, svc *authn.Service) {
	app.Post("/api/v1/auth/otp/request", func(c fiber.Ctx) error {
		tenant := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		var req struct {
			Email string `json:"email"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_payload", "message": "invalid payload"}})
		}
		result, err := svc.RequestOTP(c.Context(), tenant, req.Email, c.IP(), c.Get(fiber.HeaderUserAgent))
		if err != nil {
			return writeAuthnError(c, err)
		}
		return c.JSON(result)
	})

	app.Post("/api/v1/auth/otp/verify", func(c fiber.Ctx) error {
		tenant := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		var req struct {
			Email string `json:"email"`
			Code  string `json:"code"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_payload", "message": "invalid payload"}})
		}
		result, err := svc.VerifyOTP(c.Context(), tenant, req.Email, req.Code, c.IP(), c.Get(fiber.HeaderUserAgent))
		if err != nil {
			return writeAuthnError(c, err)
		}
		setSessionCookie(c, result.Token, result.ExpiresAt)
		return c.JSON(result)
	})

	app.Post("/api/v1/auth/sso/ticket", authz.RequireAuthenticated(), func(c fiber.Ctx) error {
		tenant := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		principal, _ := authz.PrincipalFromContext(c)
		var req struct {
			TargetOrigin string `json:"target_origin"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_payload", "message": "invalid payload"}})
		}
		result, err := svc.IssueSSOTicket(c.Context(), tenant, principal.AccountID, req.TargetOrigin)
		if err != nil {
			return writeAuthnError(c, err)
		}
		return c.JSON(result)
	})

	app.Post("/api/v1/auth/sso/exchange", func(c fiber.Ctx) error {
		tenant := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		var req struct {
			Ticket string `json:"ticket"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_payload", "message": "invalid payload"}})
		}
		result, err := svc.ExchangeSSOTicket(c.Context(), tenant, req.Ticket, c.IP(), c.Get(fiber.HeaderUserAgent))
		if err != nil {
			return writeAuthnError(c, err)
		}
		setSessionCookie(c, result.Token, result.ExpiresAt)
		return c.JSON(result)
	})

	app.Get("/api/v1/auth/session", func(c fiber.Ctx) error {
		tenant := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		token, present := requestToken(c)
		if !present {
			return c.JSON(authn.SessionInfo{Authenticated: false})
		}
		info, err := svc.CurrentSession(c.Context(), tenant, token)
		if err != nil {
			return writeAuthnError(c, err)
		}
		return c.JSON(info)
	})

	app.Post("/api/v1/auth/logout", func(c fiber.Ctx) error {
		tenant := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		if token, present := requestToken(c); present {
			if err := svc.Logout(c.Context(), tenant, token); err != nil {
				return writeAuthnError(c, err)
			}
		}
		clearSessionCookie(c)
		return c.SendStatus(204)
	})
}

func requestToken(c fiber.Ctx) (string, bool) {
	if token, present, err := authz.ParseBearerHeader(c.Get(fiber.HeaderAuthorization)); err == nil && present {
		return token, true
	}
	return authz.TokenFromCookie(c)
}

func setSessionCookie(c fiber.Ctx, token string, expires time.Time) {
	c.Cookie(&fiber.Cookie{
		Name:     authz.SessionCookieName,
		Value:    token,
		Path:     "/",
		Expires:  expires,
		HTTPOnly: true,
		Secure:   requestIsHTTPS(c),
		SameSite: fiber.CookieSameSiteLaxMode,
	})
}

func clearSessionCookie(c fiber.Ctx) {
	c.Cookie(&fiber.Cookie{
		Name:     authz.SessionCookieName,
		Value:    "",
		Path:     "/",
		Expires:  time.Now().Add(-time.Hour),
		HTTPOnly: true,
		Secure:   requestIsHTTPS(c),
		SameSite: fiber.CookieSameSiteLaxMode,
	})
}

func requestIsHTTPS(c fiber.Ctx) bool {
	if c.Secure() {
		return true
	}
	if strings.Contains(c.Get("Cf-Visitor"), "https") {
		return true
	}
	return strings.EqualFold(c.Get(fiber.HeaderXForwardedProto), "https")
}

func writeAuthnError(c fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, authn.ErrUnknownAccount):
		return c.Status(404).JSON(fiber.Map{"error": fiber.Map{"code": "unknown_account", "message": authn.ErrUnknownAccount.Error()}})
	case errors.Is(err, authn.ErrInvalidCode):
		return c.Status(401).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_code", "message": authn.ErrInvalidCode.Error()}})
	case errors.Is(err, authn.ErrTooManyAttempts):
		return c.Status(429).JSON(fiber.Map{"error": fiber.Map{"code": "too_many_attempts", "message": authn.ErrTooManyAttempts.Error()}})
	case errors.Is(err, authn.ErrInvalidSSOTarget):
		return c.Status(400).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_sso_target", "message": authn.ErrInvalidSSOTarget.Error()}})
	case errors.Is(err, authn.ErrInvalidSSOTicket):
		return c.Status(401).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_sso_ticket", "message": authn.ErrInvalidSSOTicket.Error()}})
	default:
		return c.Status(503).JSON(fiber.Map{"error": fiber.Map{"code": "authentication_unavailable", "message": "Authentication is temporarily unavailable."}})
	}
}

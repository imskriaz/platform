package main

import (
	"errors"
	"net"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/authn"
	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/gofiber/fiber/v3"
)

// registerAuthRoutes exposes the passwordless email OTP sign-in flow. Browser
// clients receive the session token in an HttpOnly cookie scoped to the
// network's registrable domain, so one sign-in covers every site of a network
// (e.g. myn.tecnaa.org and new.tecnaa.org share .tecnaa.org).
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
		Domain:   sessionCookieDomain(c.Hostname()),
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
		Domain:   sessionCookieDomain(c.Hostname()),
		Expires:  time.Now().Add(-time.Hour),
		HTTPOnly: true,
		Secure:   requestIsHTTPS(c),
		SameSite: fiber.CookieSameSiteLaxMode,
	})
}

// sessionCookieDomain scopes the cookie to the registrable domain (last two
// labels) so every site of a network shares the sign-in. Single-label hosts
// (localhost, IPs) get a host-only cookie.
func sessionCookieDomain(host string) string {
	host = tenancy.NormalizeHost(host)
	if host == "" || net.ParseIP(host) != nil {
		return ""
	}
	parts := strings.Split(host, ".")
	if len(parts) < 2 {
		return ""
	}
	return "." + strings.Join(parts[len(parts)-2:], ".")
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
	default:
		return c.Status(503).JSON(fiber.Map{"error": fiber.Map{"code": "authentication_unavailable", "message": "Authentication is temporarily unavailable."}})
	}
}

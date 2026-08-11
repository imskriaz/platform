package auth

import (
	"errors"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

func registerBrowserRoutes(group fiber.Router, service *Service) {
	browser := group.Group("/browser", browserNoStore)
	browser.Get("/config", func(c fiber.Ctx) error {
		result, err := service.BrowserConfig(c.Context(), tenantContext(c))
		if err != nil {
			return browserAuthError(c, err)
		}
		return c.JSON(result)
	})
	browser.Post("/start", func(c fiber.Ctx) error {
		var input BrowserStartInput
		if err := c.Bind().Body(&input); err != nil {
			return invalidRequest(c)
		}
		result, err := service.StartBrowserFlow(c.Context(), tenantContext(c), requestOrigin(c), input)
		if err != nil {
			return browserAuthError(c, err)
		}
		setBrowserFlowCookie(c, result.FlowCookie, result.ExpiresAt)
		return c.JSON(result.Result)
	})
	browser.Get("/authorize", func(c fiber.Ctx) error {
		result, err := service.AuthorizeBrowserFlow(
			c.Context(),
			tenantContext(c),
			strings.TrimSpace(c.Cookies(SessionCookieName)),
			c.Query("target_url"),
			c.Query("state"),
			c.Query("code_challenge"),
		)
		if err != nil {
			return browserAuthError(c, err)
		}
		c.Set(fiber.HeaderReferrerPolicy, "no-referrer")
		return c.Redirect().Status(fiber.StatusSeeOther).To(result.RedirectURL)
	})
	browser.Post("/exchange", func(c fiber.Ctx) error {
		var input BrowserExchangeInput
		if err := c.Bind().Body(&input); err != nil {
			return invalidRequest(c)
		}
		tenant := tenantContext(c)
		result, err := service.ExchangeBrowserFlow(
			c.Context(),
			tenant,
			requestOrigin(c),
			strings.TrimSpace(c.Cookies(browserFlowCookieName)),
			input,
		)
		if err != nil {
			return browserAuthError(c, err)
		}
		setSessionCookie(c, result.SessionToken, result.ExpiresAt)
		clearBrowserFlowCookie(c)
		return c.JSON(result.Result)
	})
}

func browserNoStore(c fiber.Ctx) error {
	c.Set(fiber.HeaderCacheControl, "no-store")
	c.Set(fiber.HeaderPragma, "no-cache")
	return c.Next()
}

func requestOrigin(c fiber.Ctx) string {
	tenant := tenantContext(c)
	if headerOrigin := strings.TrimSpace(c.Get(fiber.HeaderOrigin)); headerOrigin != "" {
		origin, hostname, err := tenancy.NormalizeRequestOrigin(headerOrigin, c.Host())
		if err != nil || !tenant.Valid() || hostname != tenancy.NormalizeHost(tenant.Hostname) {
			return ""
		}
		return origin
	}
	origin, hostname, err := tenancy.NormalizeRequestOrigin(c.Scheme()+"://"+c.Host(), c.Host())
	if err != nil || !tenant.Valid() || hostname != tenancy.NormalizeHost(tenant.Hostname) {
		return ""
	}
	return origin
}

func secureBrowserRequest(c fiber.Ctx) bool {
	return strings.EqualFold(c.Scheme(), "https") || !localDevelopmentHost(tenancy.NormalizeHost(c.Hostname()))
}

func setBrowserFlowCookie(c fiber.Ctx, value string, expiresAt time.Time) {
	c.Cookie(&fiber.Cookie{
		Name:     browserFlowCookieName,
		Value:    value,
		Path:     "/",
		Expires:  expiresAt,
		MaxAge:   int(time.Until(expiresAt).Seconds()),
		Secure:   secureBrowserRequest(c),
		HTTPOnly: true,
		SameSite: fiber.CookieSameSiteLaxMode,
	})
}

func clearBrowserFlowCookie(c fiber.Ctx) {
	c.Cookie(&fiber.Cookie{
		Name:     browserFlowCookieName,
		Value:    "",
		Path:     "/",
		Expires:  time.Unix(0, 0),
		MaxAge:   -1,
		Secure:   secureBrowserRequest(c),
		HTTPOnly: true,
		SameSite: fiber.CookieSameSiteLaxMode,
	})
}

func browserAuthError(c fiber.Ctx, err error) error {
	if errors.Is(err, ErrInvalidBrowserFlow) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": fiber.Map{
			"code": "invalid_browser_flow", "message": "The browser authentication flow is invalid or expired.",
		}})
	}
	if errors.Is(err, ErrBrowserAccessDenied) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": fiber.Map{
			"code": "browser_access_denied", "message": "This user cannot access the requested Site.",
		}})
	}
	return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
		"code": "authentication_unavailable", "message": "Authentication is temporarily unavailable.",
	}})
}

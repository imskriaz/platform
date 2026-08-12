package auth

import (
	"errors"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

func registerBrowserRoutes(group fiber.Router, service *Service) {
	browser := group.Group("/browser")
	browser.Post("/start", func(c fiber.Ctx) error {
		var input BrowserStartInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return invalidRequest(c)
		}
		result, err := service.StartBrowserFlow(
			c.Context(),
			tenantContext(c),
			requestOrigin(c),
			strings.TrimSpace(c.Cookies(SessionCookieName)),
			input,
		)
		if err != nil {
			return browserAuthError(c, err)
		}
		if result.FlowCookie != "" {
			setBrowserFlowCookie(c, result.FlowCookie, result.ExpiresAt)
		}
		return c.JSON(result.Result)
	})
	browser.Post("/authorize", func(c fiber.Ctx) error {
		var input BrowserAuthorizeInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return invalidRequest(c)
		}
		result, err := service.AuthorizeBrowserFlow(
			c.Context(),
			tenantContext(c),
			strings.TrimSpace(c.Cookies(SessionCookieName)),
			input,
		)
		if err != nil {
			return browserAuthError(c, err)
		}
		c.Set(fiber.HeaderReferrerPolicy, "no-referrer")
		return c.JSON(result.Result)
	})
	browser.Post("/exchange", func(c fiber.Ctx) error {
		var input BrowserExchangeInput
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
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

func requestOrigin(c fiber.Ctx) string {
	tenant := tenantContext(c)
	if headerOrigin := strings.TrimSpace(c.Get(fiber.HeaderOrigin)); headerOrigin != "" {
		origin, err := tenancy.NormalizeRequestOrigin(headerOrigin, c.Scheme(), c.Host())
		if err != nil || !tenant.Valid() || origin != tenant.Origin {
			return ""
		}
		return origin
	}
	origin, err := tenancy.NormalizeRequestOrigin(c.Scheme()+"://"+c.Host(), c.Scheme(), c.Host())
	if err != nil || !tenant.Valid() || origin != tenant.Origin {
		return ""
	}
	return origin
}

func secureBrowserRequest(c fiber.Ctx) bool {
	address, err := tenancy.ParseAbsoluteSiteURL(c.Scheme() + "://" + c.Host())
	return err != nil || address.Scheme == "https"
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
	if errors.Is(err, ErrBrowserAuthenticationRequired) {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": fiber.Map{
			"code": "authentication_required", "message": "Sign in to continue.",
		}})
	}
	if errors.Is(err, ErrBrowserFlowThrottled) {
		c.Set(fiber.HeaderRetryAfter, "60")
		return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{"error": fiber.Map{
			"code": "browser_flow_throttled", "message": "Please wait a moment, then try again.",
		}})
	}
	return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
		"code": "authentication_unavailable", "message": "Authentication is temporarily unavailable.",
	}})
}

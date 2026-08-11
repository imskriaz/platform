package tenancy

import (
	"errors"
	"strings"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	allowedCORSMethods = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
	allowedCORSHeaders = "Authorization, Content-Type, X-Request-ID, " + SitePathHeader
	exposedCORSHeaders = "X-Request-ID"
)

var allowedRequestHeaders = map[string]bool{
	"authorization": true, "content-type": true,
	"x-request-id": true, strings.ToLower(SitePathHeader): true,
}

// DatabaseCORS accepts only exact same-origin browser requests whose effective
// URL resolves to an active Site. No hostname-only comparison is sufficient.
func DatabaseCORS(pool *pgxpool.Pool) fiber.Handler {
	return func(c fiber.Ctx) error {
		rawOrigin := strings.TrimSpace(c.Get(fiber.HeaderOrigin))
		if rawOrigin == "" {
			return c.Next()
		}
		origin, err := NormalizeRequestOrigin(rawOrigin, c.Scheme(), c.Host())
		if err != nil {
			return corsRejected(c, "Cross-origin API requests are not allowed.")
		}
		if !requestedHeadersAllowed(c.Get("Access-Control-Request-Headers")) {
			return corsRejected(c, "The request contains headers that are not allowed.")
		}
		requestPath := c.Get(SitePathHeader)
		if requestPath == "" {
			requestPath = c.Path()
		} else {
			c.Append(fiber.HeaderVary, SitePathHeader)
		}
		target, err := ResolveByURL(c.Context(), pool, origin, requestPath)
		if err != nil {
			if errors.Is(err, ErrDatabaseUnavailable) {
				return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
					"code": "tenant_registry_unavailable", "message": "Site verification is temporarily unavailable.",
				}})
			}
			return corsRejected(c, "This Site URL is invalid or inactive.")
		}
		c.Locals(LocalKey, target)
		c.Set(fiber.HeaderAccessControlAllowOrigin, origin)
		c.Set(fiber.HeaderAccessControlAllowCredentials, "true")
		c.Set(fiber.HeaderAccessControlAllowMethods, allowedCORSMethods)
		c.Set(fiber.HeaderAccessControlAllowHeaders, allowedCORSHeaders)
		c.Set(fiber.HeaderAccessControlExposeHeaders, exposedCORSHeaders)
		c.Append(fiber.HeaderVary, fiber.HeaderOrigin)
		if c.Method() == fiber.MethodOptions {
			return c.SendStatus(fiber.StatusNoContent)
		}
		return c.Next()
	}
}

// NormalizeRequestOrigin validates an Origin against the effective request
// scheme and authority, returning their exact canonical origin.
func NormalizeRequestOrigin(raw, requestScheme, requestAuthority string) (string, error) {
	origin, err := ParseAbsoluteSiteURL(raw)
	if err != nil || origin.PathPrefix != "/" || origin.URL != origin.Origin {
		return "", ErrUnknownSiteURL
	}
	effective, err := ParseAbsoluteSiteURL(requestScheme + "://" + requestAuthority)
	if err != nil || effective.PathPrefix != "/" || effective.URL != effective.Origin ||
		origin.Origin != effective.Origin {
		return "", ErrUnknownSiteURL
	}
	return origin.Origin, nil
}

func requestedHeadersAllowed(raw string) bool {
	for _, header := range strings.Split(raw, ",") {
		header = strings.ToLower(strings.TrimSpace(header))
		if header != "" && !allowedRequestHeaders[header] {
			return false
		}
	}
	return true
}

func corsRejected(c fiber.Ctx, message string) error {
	return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": fiber.Map{
		"code": "origin_not_allowed", "message": message,
	}})
}

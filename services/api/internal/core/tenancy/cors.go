package tenancy

import (
	"errors"
	"net/url"
	"strings"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	allowedCORSMethods = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
	allowedCORSHeaders = "Authorization, Content-Type, If-Match, Idempotency-Key, X-Request-ID, X-AlumniCommons-Site-Path"
	exposedCORSHeaders = "ETag, Location, X-Request-ID"
)

var allowedRequestHeaders = map[string]bool{
	"authorization": true, "content-type": true, "if-match": true,
	"idempotency-key": true, "x-request-id": true, "x-alumnicommons-site-path": true,
}

// DatabaseCORS accepts only same-origin browser requests whose hostname is an
// active canonical Site address. Unknown Sites fail before preflight, and no
// environment allowlist can drift from the tenant registry.
func DatabaseCORS(pool *pgxpool.Pool) fiber.Handler {
	return func(c fiber.Ctx) error {
		origin := strings.TrimSpace(c.Get(fiber.HeaderOrigin))
		if origin == "" {
			return c.Next()
		}

		originHost, err := originHostname(origin)
		if err != nil {
			return corsRejected(c, "This domain is invalid or inactive.")
		}
		if originHost != NormalizeHost(c.Hostname()) {
			return corsRejected(c, "Cross-site API requests are not allowed.")
		}
		if !requestedHeadersAllowed(c.Get("Access-Control-Request-Headers")) {
			return corsRejected(c, "The request contains headers that are not allowed.")
		}

		active, err := ActiveSiteHostname(c.Context(), pool, originHost)
		if err != nil {
			if errors.Is(err, ErrDatabaseUnavailable) {
				return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
					"code": "tenant_registry_unavailable", "message": "Domain verification is temporarily unavailable.",
				}})
			}
			return corsRejected(c, "This domain is invalid or inactive.")
		}
		if !active {
			return corsRejected(c, "This domain is invalid or inactive.")
		}
		requestPath := c.Get("X-AlumniCommons-Site-Path")
		if requestPath == "" {
			requestPath = c.Path()
		}
		target, err := ResolveByAddress(c.Context(), pool, c.Hostname(), requestPath)
		if err != nil {
			if errors.Is(err, ErrDatabaseUnavailable) {
				return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
					"code": "tenant_registry_unavailable", "message": "Domain verification is temporarily unavailable.",
				}})
			}
			return corsRejected(c, "This domain is invalid or inactive.")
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

func originHostname(raw string) (string, error) {
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" || parsed.User != nil || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", ErrUnknownAddress
	}
	host := NormalizeHost(parsed.Host)
	if host == "" || strings.ContainsAny(host, "/\\") {
		return "", ErrUnknownAddress
	}
	return host, nil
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

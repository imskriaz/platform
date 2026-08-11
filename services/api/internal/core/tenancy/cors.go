package tenancy

import (
	"errors"
	"net"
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

		normalizedOrigin, originHost, err := NormalizeRequestOrigin(origin, c.Host())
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
		c.Set(fiber.HeaderAccessControlAllowOrigin, normalizedOrigin)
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

// NormalizeRequestOrigin validates a browser Origin against the effective
// request authority. Public Sites require HTTPS; localhost Sites may use HTTP.
// Default ports are canonicalized so equivalent browser origins compare equal.
func NormalizeRequestOrigin(raw, requestHost string) (string, string, error) {
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" || parsed.User != nil || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", "", ErrUnknownAddress
	}
	hostname := NormalizeHost(parsed.Hostname())
	if hostname == "" || strings.ContainsAny(hostname, "/\\") {
		return "", "", ErrUnknownAddress
	}
	if parsed.Scheme != "https" && !localDevelopmentHost(hostname) {
		return "", "", ErrUnknownAddress
	}
	originAuthority, err := normalizedAuthority(parsed.Scheme, parsed.Host)
	if err != nil {
		return "", "", ErrUnknownAddress
	}
	requestAuthority, err := normalizedAuthority(parsed.Scheme, requestHost)
	if err != nil || originAuthority != requestAuthority {
		return "", "", ErrUnknownAddress
	}
	return parsed.Scheme + "://" + originAuthority, hostname, nil
}

func normalizedAuthority(scheme, rawHost string) (string, error) {
	parsed, err := url.Parse(scheme + "://" + strings.TrimSpace(rawHost))
	if err != nil || parsed.Host == "" || parsed.User != nil || parsed.Path != "" {
		return "", ErrUnknownAddress
	}
	hostname := strings.ToLower(strings.TrimSuffix(parsed.Hostname(), "."))
	if hostname == "" {
		return "", ErrUnknownAddress
	}
	port := parsed.Port()
	if (scheme == "https" && port == "443") || (scheme == "http" && port == "80") {
		port = ""
	}
	if port == "" {
		return hostname, nil
	}
	return net.JoinHostPort(hostname, port), nil
}

func localDevelopmentHost(hostname string) bool {
	return hostname == "localhost" || strings.HasSuffix(hostname, ".localhost")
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

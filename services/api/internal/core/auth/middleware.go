package auth

import (
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

const SessionCookieName = "alumnicommons_session"

func BearerToken(c fiber.Ctx) string {
	value := strings.TrimSpace(c.Get(fiber.HeaderAuthorization))
	if len(value) < 8 || !strings.EqualFold(value[:7], "Bearer ") {
		return ""
	}
	return strings.TrimSpace(value[7:])
}

func SessionToken(c fiber.Ctx) string {
	if token := BearerToken(c); token != "" {
		return token
	}
	return strings.TrimSpace(c.Cookies(SessionCookieName))
}

func Optional(service *Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		session, err := service.Session(c.Context(), tenant, SessionToken(c))
		if err != nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
				"code": "authentication_unavailable", "message": "Authentication is temporarily unavailable.",
			}})
		}
		if session.Authenticated && session.User != nil {
			c.Locals(PrincipalKey, *session.User)
			tenant.UserID = session.User.ID
			c.Locals(tenancy.LocalKey, tenant)
		}
		return c.Next()
	}
}

func UserFromContext(c fiber.Ctx) (User, bool) {
	user, ok := c.Locals(PrincipalKey).(User)
	return user, ok
}

func RequireAuthenticated(c fiber.Ctx) error {
	if _, ok := UserFromContext(c); !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": fiber.Map{
			"code": "authentication_required", "message": "Sign in to continue.",
		}})
	}
	return c.Next()
}

func RequirePlatformAdmin(c fiber.Ctx) error {
	user, ok := UserFromContext(c)
	if !ok || !user.PlatformAdmin {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": fiber.Map{
			"code": "platform_admin_required", "message": "Platform administrator access is required.",
		}})
	}
	return c.Next()
}

func RequireNetworkAdmin(c fiber.Ctx) error {
	user, ok := UserFromContext(c)
	if !ok || (!user.PlatformAdmin && user.NetworkRole != "administrator") {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": fiber.Map{
			"code": "network_admin_required", "message": "Network administrator access is required.",
		}})
	}
	return c.Next()
}

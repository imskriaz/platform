package authz

import (
	"context"
	"errors"
	"net/http"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/gofiber/fiber/v3"
)

type Authenticator interface {
	Authenticate(context.Context, tenancy.TenantContext, string) (Principal, error)
}

// OptionalBearer keeps public routes anonymous when no credential is present.
// An explicit Authorization header remains strict. An expired browser cookie
// falls back to anonymous access so it cannot block public pages or re-login.
func OptionalBearer(authenticator Authenticator) fiber.Handler {
	return func(c fiber.Ctx) error {
		token, present, err := ParseBearerHeader(c.Get(fiber.HeaderAuthorization))
		if err != nil {
			return writeAuthError(c, err)
		}
		fromCookie := false
		if !present {
			token, present = TokenFromCookie(c)
			fromCookie = present
		}
		if !present {
			return c.Next()
		}
		tenant, ok := tenantFromContext(c)
		if !ok || authenticator == nil {
			return writeAuthError(c, ErrAuthUnavailable)
		}
		principal, err := authenticator.Authenticate(c.Context(), tenant, token)
		if err != nil {
			if fromCookie && errors.Is(err, ErrInvalidToken) {
				return c.Next()
			}
			return writeAuthError(c, err)
		}
		if !principal.Authenticated() {
			return writeAuthError(c, ErrInvalidToken)
		}
		tenant.AccountID = principal.AccountID
		c.Locals(PrincipalLocalKey, principal)
		c.Locals(tenancy.LocalKey, tenant)
		return c.Next()
	}
}

func RequireAuthenticated() fiber.Handler {
	return func(c fiber.Ctx) error {
		principal, ok := PrincipalFromContext(c)
		if !ok || !principal.Authenticated() {
			return writeAuthError(c, ErrMissingCredentials)
		}
		return c.Next()
	}
}

// RequireNetworkMember gates member-level actions (the user access level):
// an authenticated account with an active membership in the resolved Network.
// Moderator and administrator capabilities remain role-gated via
// RequireCapability.
func RequireNetworkMember() fiber.Handler {
	return func(c fiber.Ctx) error {
		principal, ok := PrincipalFromContext(c)
		if !ok || !principal.Authenticated() {
			return writeAuthError(c, ErrMissingCredentials)
		}
		if !principal.MemberAccess && !principal.PlatformAccess {
			return writeAuthError(c, ErrForbidden)
		}
		return c.Next()
	}
}

func RequireCapability(capability string) fiber.Handler {
	return func(c fiber.Ctx) error {
		principal, ok := PrincipalFromContext(c)
		if !ok || !principal.Authenticated() {
			return writeAuthError(c, ErrMissingCredentials)
		}
		tenant, ok := tenantFromContext(c)
		if !ok {
			return writeAuthError(c, ErrAuthUnavailable)
		}
		if !principal.HasCapability(capability, Scope(tenant.Scope), tenant.SiteID) {
			return writeAuthError(c, ErrForbidden)
		}
		return c.Next()
	}
}

func WithAdminScope(scope Scope) fiber.Handler {
	return func(c fiber.Ctx) error {
		principal, ok := PrincipalFromContext(c)
		if !ok || !principal.Authenticated() {
			return writeAuthError(c, ErrMissingCredentials)
		}
		tenant, ok := tenantFromContext(c)
		if !ok {
			return writeAuthError(c, ErrAuthUnavailable)
		}
		updated, err := ApplyAdminScope(tenant, principal, scope)
		if err != nil {
			return writeAuthError(c, err)
		}
		c.Locals(tenancy.LocalKey, updated)
		return c.Next()
	}
}

func PrincipalFromContext(c fiber.Ctx) (Principal, bool) {
	principal, ok := c.Locals(PrincipalLocalKey).(Principal)
	return principal, ok
}

func tenantFromContext(c fiber.Ctx) (tenancy.TenantContext, bool) {
	tenant, ok := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	return tenant, ok
}

func writeAuthError(c fiber.Ctx, err error) error {
	status := http.StatusUnauthorized
	code := "authentication_required"
	message := "Authentication is required."
	if errors.Is(err, ErrInvalidToken) {
		code = "invalid_access_token"
		message = "The bearer token is invalid or expired."
	} else if errors.Is(err, ErrForbidden) {
		status = http.StatusForbidden
		code = "forbidden"
		message = "The authenticated account does not have permission for this action."
	} else if errors.Is(err, ErrAuthUnavailable) || errors.Is(err, tenancy.ErrDatabaseUnavailable) {
		status = http.StatusServiceUnavailable
		code = "authentication_unavailable"
		message = "Authentication is temporarily unavailable."
	}
	if status == http.StatusUnauthorized {
		c.Set(fiber.HeaderWWWAuthenticate, `Bearer realm="alumnicommons"`)
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

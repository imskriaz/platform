package main

import (
	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/identity"
	"github.com/alumnicommons/platform/services/api/internal/profiles"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Member-facing routes: the member directory profile and the member's own
// profile self-service. Member PII always requires authentication; profile
// self-service additionally requires an active membership.
func registerMemberRoutes(app *fiber.App, pool *pgxpool.Pool, identitySvc *identity.Service, profileSvc *profiles.Service) {
	app.Get("/api/v1/members/:slug", authz.RequireAuthenticated(), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		member, err := identitySvc.GetMemberBySlug(c.Context(), pool, tCtx, c.Params("slug"))
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(member)
	})

	app.Get("/api/v1/me/profile", authz.RequireNetworkMember(), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		profile, err := profileSvc.GetMemberProfile(c.Context(), tCtx)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(profile)
	})

	app.Put("/api/v1/me/profile", authz.RequireNetworkMember(), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		var input profiles.UpdateMemberProfileInput
		if err := c.Bind().Body(&input); err != nil {
			return writeBindError(c)
		}
		input.CorrelationID = c.GetRespHeader("X-Request-ID")
		profile, err := profileSvc.UpdateMemberProfile(c.Context(), tCtx, input)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(profile)
	})
}

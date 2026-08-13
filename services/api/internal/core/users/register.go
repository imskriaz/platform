package users

import (
	"errors"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func Register(app *fiber.App, repository *Repository, roleService *roles.Service) {
	app.Get("/api/v1/users", auth.RequireAuthenticated, roles.RequireCapability(roleService, "core.directory", roles.Action("view")), func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		limit, _ := strconv.Atoi(c.Query("limit"))
		offset, _ := strconv.Atoi(c.Query("offset"))
		items, err := repository.List(c.Context(), tenant, pagination.Input{Limit: limit, Offset: offset})
		if err != nil {
			return unavailable(c)
		}
		return c.JSON(items)
	})

	platform := app.Group("/api/v1/admin/platform/users", auth.RequirePlatformAdmin)
	platform.Get("", func(c fiber.Ctx) error {
		input, err := adminPagination(c)
		if err != nil {
			return adminResult(c, nil, err)
		}
		value, err := repository.ListPlatform(c.Context(), input, c.Query("search"))
		return adminResult(c, value, err)
	})
	platform.Get("/role-options", func(c fiber.Ctx) error {
		scopeType := roles.ScopeType(strings.TrimSpace(c.Query("scope_type")))
		scope := roles.Scope{ScopeType: scopeType, NetworkID: strings.TrimSpace(c.Query("network_id"))}
		if scopeType == roles.ScopeSite {
			scope.SiteID = strings.TrimSpace(c.Query("site_id"))
		}
		if scopeType != roles.ScopeNetwork && scopeType != roles.ScopeSite {
			return adminResult(c, nil, ErrInvalidInput)
		}
		principal, _ := auth.UserFromContext(c)
		value, err := roleService.List(c.Context(), roles.Actor{UserID: principal.ID, NetworkID: scope.NetworkID, PlatformAdmin: true}, scope)
		if errors.Is(err, roles.ErrInvalidInput) || errors.Is(err, roles.ErrInvalidScope) {
			err = ErrInvalidInput
		}
		return adminResult(c, value, err)
	})
	platform.Get("/:userId", func(c fiber.Ctx) error {
		value, err := repository.GetPlatform(c.Context(), c.Params("userId"))
		return adminResult(c, value, err)
	})
	platform.Patch("/:userId", func(c fiber.Ctx) error {
		var input UpdatePlatformUser
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return adminResult(c, nil, ErrInvalidInput)
		}
		value, err := repository.UpdatePlatform(c.Context(), c.Params("userId"), input)
		return adminResult(c, value, err)
	})
	platform.Patch("/:userId/memberships/:networkId", func(c fiber.Ctx) error {
		var input UpdateMembership
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return adminResult(c, nil, ErrInvalidInput)
		}
		err := repository.UpdateMembershipStatus(c.Context(), tenancy.TenantContext{Scope: "platform"}, true, c.Params("userId"), c.Params("networkId"), input.Status)
		return adminResult(c, fiber.Map{"id": c.Params("userId")}, err)
	})
	platform.Post("/:userId/memberships/:networkId/member-slug", func(c fiber.Ctx) error {
		var input RegenerateMemberSlug
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return adminResult(c, nil, ErrInvalidInput)
		}
		value, err := repository.RegenerateMemberSlug(c.Context(), tenancy.TenantContext{Scope: "platform"}, true, c.Params("userId"), c.Params("networkId"), input.ExpectedMemberSlug)
		return adminResult(c, fiber.Map{"member_slug": value}, err)
	})
	platform.Put("/:userId/memberships/:networkId/role", func(c fiber.Ctx) error {
		return assignUserRole(c, roleService, roles.Scope{ScopeType: roles.ScopeNetwork, NetworkID: c.Params("networkId")})
	})
	platform.Put("/:userId/memberships/:networkId/sites/:siteId/role", func(c fiber.Ctx) error {
		return assignUserRole(c, roleService, roles.Scope{ScopeType: roles.ScopeSite, NetworkID: c.Params("networkId"), SiteID: c.Params("siteId")})
	})

	network := app.Group("/api/v1/admin/network/users", auth.RequireNetworkAdmin)
	network.Get("", func(c fiber.Ctx) error {
		input, err := adminPagination(c)
		if err != nil {
			return adminResult(c, nil, err)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		roleScope := strings.TrimSpace(c.Query("scope_type"))
		if roleScope == "" {
			roleScope = "network"
		}
		if roleScope != "network" && roleScope != "site" {
			return adminResult(c, nil, ErrInvalidInput)
		}
		defaultRole, err := defaultRoleForRequest(c, roleService, tenant, roleScope)
		if err != nil {
			return adminResult(c, nil, err)
		}
		value, err := repository.ListNetworkAdmin(c.Context(), tenant, input, c.Query("search"), roleScope, defaultRole.Key)
		return adminResult(c, value, err)
	})
	network.Get("/:userId", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		roleScope := strings.TrimSpace(c.Query("scope_type"))
		if roleScope == "" {
			roleScope = "network"
		}
		if roleScope != "network" && roleScope != "site" {
			return adminResult(c, nil, ErrInvalidInput)
		}
		defaultRole, err := defaultRoleForRequest(c, roleService, tenant, roleScope)
		if err != nil {
			return adminResult(c, nil, err)
		}
		value, err := repository.GetNetworkAdmin(c.Context(), tenant, c.Params("userId"), roleScope, defaultRole.Key)
		return adminResult(c, value, err)
	})
	network.Patch("/:userId", func(c fiber.Ctx) error {
		var input UpdateMembership
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return adminResult(c, nil, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		err := repository.UpdateMembershipStatus(c.Context(), tenant, false, c.Params("userId"), tenant.NetworkID, input.Status)
		return adminResult(c, fiber.Map{"id": c.Params("userId")}, err)
	})
	network.Post("/:userId/member-slug", func(c fiber.Ctx) error {
		var input RegenerateMemberSlug
		if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
			return adminResult(c, nil, ErrInvalidInput)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		value, err := repository.RegenerateMemberSlug(c.Context(), tenant, false, c.Params("userId"), tenant.NetworkID, input.ExpectedMemberSlug)
		return adminResult(c, fiber.Map{"member_slug": value}, err)
	})
	network.Put("/:userId/sites/:siteId/role", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		return assignUserRole(c, roleService, roles.Scope{ScopeType: roles.ScopeSite, NetworkID: tenant.NetworkID, SiteID: c.Params("siteId")})
	})

	site := app.Group(
		"/api/v1/admin/site/users",
		auth.RequireAuthenticated,
		roles.RequireScopeCapability(roleService, nil, roles.ScopeSite, "core.directory", roles.Action("manage")),
	)
	site.Get("", func(c fiber.Ctx) error {
		input, err := adminPagination(c)
		if err != nil {
			return adminResult(c, nil, err)
		}
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		defaultRole, err := defaultRoleForRequest(c, roleService, tenant, "site")
		if err != nil {
			return adminResult(c, nil, err)
		}
		value, err := repository.ListNetworkAdmin(c.Context(), tenant, input, c.Query("search"), "site", defaultRole.Key)
		return adminResult(c, value, err)
	})
	site.Get("/:userId", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		defaultRole, err := defaultRoleForRequest(c, roleService, tenant, "site")
		if err != nil {
			return adminResult(c, nil, err)
		}
		value, err := repository.GetNetworkAdmin(c.Context(), tenant, c.Params("userId"), "site", defaultRole.Key)
		return adminResult(c, value, err)
	})
	site.Put("/:userId/role", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		return assignUserRole(c, roleService, roles.Scope{
			ScopeType: roles.ScopeSite,
			NetworkID: tenant.NetworkID,
			SiteID: tenant.SiteID,
		})
	})
}

func assignUserRole(c fiber.Ctx, service *roles.Service, scope roles.Scope) error {
	var input AssignUserRole
	if err := httpinput.DecodeJSON(c.Body(), &input); err != nil {
		return adminResult(c, nil, ErrInvalidInput)
	}
	principal, _ := auth.UserFromContext(c)
	value, err := service.BulkAssign(c.Context(), roles.Actor{
		UserID: principal.ID, NetworkID: scope.NetworkID,
		PlatformAdmin: principal.PlatformAdmin, NetworkAdmin: principal.NetworkRole == "administrator",
	}, roles.BulkAssignInput{Scope: scope, UserIDs: []string{c.Params("userId")}, RoleKey: roles.RoleKey(input.RoleKey)})
	if errors.Is(err, roles.ErrInvalidInput) || errors.Is(err, roles.ErrInvalidScope) {
		err = ErrInvalidInput
	} else if errors.Is(err, roles.ErrRoleNotFound) {
		err = pgx.ErrNoRows
	}
	return adminResult(c, value, err)
}

func defaultRoleForRequest(c fiber.Ctx, roleService *roles.Service, tenant tenancy.TenantContext, roleScope string) (roles.RoleOption, error) {
	principal, _ := auth.UserFromContext(c)
	scope := roles.Scope{ScopeType: roles.ScopeType(roleScope), NetworkID: tenant.NetworkID}
	if roleScope == "site" {
		scope.SiteID = tenant.SiteID
	}
	return roleService.DefaultRole(c.Context(), roles.Actor{
		UserID: principal.ID, NetworkID: tenant.NetworkID,
		PlatformAdmin: principal.PlatformAdmin, NetworkAdmin: principal.NetworkRole == "administrator",
	}, scope)
}

func queryInt(c fiber.Ctx, key string) int {
	value, _ := strconv.Atoi(c.Query(key))
	return value
}

func adminPagination(c fiber.Ctx) (pagination.Input, error) {
	input := pagination.Input{Limit: 100}
	if raw := c.Query("limit"); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 1 || value > 200 {
			return pagination.Input{}, ErrInvalidInput
		}
		input.Limit = value
	}
	if raw := c.Query("offset"); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 0 {
			return pagination.Input{}, ErrInvalidInput
		}
		input.Offset = value
	}
	return input, nil
}

func adminResult(c fiber.Ctx, value any, err error) error {
	if err == nil {
		return c.JSON(value)
	}
	if errors.Is(err, ErrInvalidInput) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": fiber.Map{
			"code": "invalid_input", "message": "Check the requested user and try again.",
		}})
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": fiber.Map{
			"code": "not_found", "message": "The requested user was not found.",
		}})
	}
	var databaseError *pgconn.PgError
	if errors.As(err, &databaseError) && databaseError.Code == "23505" {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": fiber.Map{
			"code": "already_exists", "message": "That email address or phone number is already in use.",
		}})
	}
	return unavailable(c)
}

func unavailable(c fiber.Ctx) error {
	return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
		"code": "users_unavailable", "message": "Users are temporarily unavailable.",
	}})
}

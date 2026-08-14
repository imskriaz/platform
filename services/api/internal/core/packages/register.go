package packages

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

type platformURLAuthority interface {
	PlatformURL(context.Context) (*string, error)
}

var revisionPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

func Register(app *fiber.App, service *Service, catalog *Catalog, roleService *roles.Service, platformSettings platformURLAuthority) {
	app.Get("/api/v1/languages", func(c fiber.Ctx) error {
		tenant, ok := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		if !ok || !tenant.Valid() {
			return packageError(c, ErrInvalidScope)
		}
		value, err := service.ActiveLanguages(c.Context(), Actor{NetworkID: tenant.NetworkID}, Scope{
			ScopeType: ScopeSite, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
		})
		if err != nil {
			return packageError(c, err)
		}
		return c.JSON(value)
	})
	admin := app.Group("/api/v1/admin/packages", auth.RequireAuthenticated)
	admin.Get("", func(c fiber.Ctx) error {
		input, err := listInput(c)
		if err != nil {
			return packageError(c, err)
		}
		actor, err := authorizePackageScope(c, roleService, platformSettings, input.Scope, roles.Action("view"))
		if err != nil {
			return packageError(c, err)
		}
		value, err := service.List(c.Context(), actor, input)
		if err != nil {
			return packageError(c, err)
		}
		return c.JSON(value)
	})
	admin.Get("/:packageKey", func(c fiber.Ctx) error {
		scope, err := queryScope(c)
		if err != nil {
			return packageError(c, err)
		}
		actor, err := authorizePackageScope(c, roleService, platformSettings, scope, roles.Action("view"))
		if err != nil {
			return packageError(c, err)
		}
		value, err := service.Get(c.Context(), actor, scope, c.Params("packageKey"))
		if err != nil {
			return packageError(c, err)
		}
		return c.JSON(value)
	})
	admin.Put("/:packageKey/state", func(c fiber.Ctx) error {
		var request struct {
			Scope        ScopeSelection `json:"scope"`
			DesiredState LifecycleState `json:"desired_state"`
			Revision     string         `json:"revision"`
		}
		if err := httpinput.DecodeJSON(c.Body(), &request); err != nil || !revisionPattern.MatchString(request.Revision) {
			return packageError(c, ErrInvalidInput)
		}
		scope, err := requestScope(c, request.Scope.ScopeType)
		if err != nil {
			return packageError(c, err)
		}
		actor, err := authorizePackageScope(c, roleService, platformSettings, scope, roles.Action("manage"))
		if err != nil {
			return packageError(c, err)
		}
		input := UpdateStateInput{Scope: scope, DesiredState: request.DesiredState, Revision: request.Revision}
		value, err := service.Update(c.Context(), actor, c.Params("packageKey"), input)
		if err != nil {
			return packageError(c, err)
		}
		return c.JSON(value)
	})

	for _, registration := range catalog.All() {
		if registration.Manifest.Type != TypeModule {
			continue
		}
		module := app.Group(registration.RoutePrefix, moduleGate(service, registration.Manifest.Key))
		registration.RegisterRoutes(module)
	}
}

func authorizePackageScope(c fiber.Ctx, service *roles.Service, platformSettings platformURLAuthority, scope Scope, action roles.Action) (Actor, error) {
	user, ok := auth.UserFromContext(c)
	tenant, tenantOK := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	if !ok || !tenantOK || !tenant.Valid() || service == nil {
		return Actor{}, ErrForbiddenScope
	}
	roleScope := roles.Scope{ScopeType: roles.ScopeType(scope.ScopeType), NetworkID: scope.NetworkID, SiteID: scope.SiteID}
	if scope.ScopeType == ScopePlatform {
		if platformSettings == nil {
			return Actor{}, ErrForbiddenScope
		}
		platformURL, err := platformSettings.PlatformURL(c.Context())
		if err != nil || platformURL == nil || *platformURL != tenant.URL {
			return Actor{}, ErrForbiddenScope
		}
	}
	roleActor := roles.Actor{UserID: user.ID, NetworkID: tenant.NetworkID, PlatformAdmin: user.PlatformAdmin, NetworkAdmin: user.NetworkRole == "administrator"}
	allowed, err := service.Allowed(c.Context(), roleActor, roleScope, "core.packages", action)
	if err != nil || !allowed {
		return Actor{}, ErrForbiddenScope
	}
	return Actor{UserID: user.ID, NetworkID: tenant.NetworkID, PlatformAdmin: user.PlatformAdmin, NetworkAdmin: user.NetworkRole == "administrator", SiteAdmin: !user.PlatformAdmin && user.NetworkRole != "administrator" && scope.ScopeType == ScopeSite}, nil
}

func moduleGate(service *Service, key string) fiber.Handler {
	return func(c fiber.Ctx) error {
		tenant, ok := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		if !ok || !tenant.Valid() {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": fiber.Map{"code": "module_inactive", "message": "This feature is not available."}})
		}
		user, _ := auth.UserFromContext(c)
		active, err := service.Active(c.Context(), Actor{UserID: user.ID, NetworkID: tenant.NetworkID}, Scope{
			ScopeType: ScopeSite, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
		}, key)
		if err != nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{"code": "module_state_unavailable", "message": "This feature is temporarily unavailable."}})
		}
		if !active {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": fiber.Map{"code": "module_inactive", "message": "This feature is not available."}})
		}
		return c.Next()
	}
}

func requestActor(c fiber.Ctx) Actor {
	user, _ := auth.UserFromContext(c)
	tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	return Actor{
		UserID: user.ID, NetworkID: tenant.NetworkID,
		PlatformAdmin: user.PlatformAdmin, NetworkAdmin: user.NetworkRole == "administrator",
	}
}

func queryScope(c fiber.Ctx) (Scope, error) {
	if strings.TrimSpace(c.Query("network_id")) != "" || strings.TrimSpace(c.Query("site_id")) != "" {
		return Scope{}, ErrInvalidInput
	}
	return requestScope(c, ScopeType(strings.TrimSpace(c.Query("scope_type"))))
}

func requestScope(c fiber.Ctx, scopeType ScopeType) (Scope, error) {
	tenant, ok := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	if !ok || !tenant.Valid() {
		return Scope{}, ErrInvalidScope
	}
	scope := Scope{ScopeType: scopeType}
	switch scopeType {
	case ScopePlatform:
		return scope, nil
	case ScopeNetwork:
		scope.NetworkID = tenant.NetworkID
	case ScopeSite:
		scope.NetworkID = tenant.NetworkID
		scope.SiteID = tenant.SiteID
	default:
		return Scope{}, ErrInvalidScope
	}
	return scope, nil
}

func listInput(c fiber.Ctx) (ListInput, error) {
	scope, err := queryScope(c)
	if err != nil {
		return ListInput{}, err
	}
	input := ListInput{
		Scope: scope, Type: PackageType(strings.TrimSpace(c.Query("type"))),
		State:        LifecycleState(strings.TrimSpace(c.Query("state"))),
		Availability: strings.TrimSpace(c.Query("availability")),
		Search:       strings.TrimSpace(c.Query("search")),
	}
	if input.Type != "" && input.Type != TypeModule && input.Type != TypeTheme && input.Type != TypeLanguage {
		return ListInput{}, ErrInvalidInput
	}
	if input.State != "" && input.State != StateEnabled && input.State != StateDisabled {
		return ListInput{}, ErrInvalidInput
	}
	if input.Availability != "" && input.Availability != "available" && input.Availability != "unavailable" {
		return ListInput{}, ErrInvalidInput
	}
	if utf8.RuneCountInString(input.Search) > 100 {
		return ListInput{}, ErrInvalidInput
	}
	input.Limit, err = queryInteger(c, "limit", 50, true)
	if err != nil {
		return ListInput{}, err
	}
	input.Offset, err = queryInteger(c, "offset", 0, false)
	if err != nil {
		return ListInput{}, err
	}
	return input, nil
}

func queryInteger(c fiber.Ctx, key string, defaultValue int, positive bool) (int, error) {
	raw := strings.TrimSpace(c.Query(key))
	if raw == "" {
		return defaultValue, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 0 || positive && value == 0 || key == "limit" && value > 100 {
		return 0, ErrInvalidInput
	}
	return value, nil
}

func packageError(c fiber.Ctx, err error) error {
	status := fiber.StatusServiceUnavailable
	code := "packages_unavailable"
	message := "Package management is temporarily unavailable."
	switch {
	case errors.Is(err, ErrInvalidInput), errors.Is(err, ErrInvalidScope):
		status, code, message = fiber.StatusBadRequest, "invalid_package_request", "Check the submitted package values and try again."
	case errors.Is(err, ErrForbiddenScope):
		status, code, message = fiber.StatusForbidden, "package_scope_forbidden", "You cannot manage packages at this scope."
	case errors.Is(err, ErrPackageNotFound):
		status, code, message = fiber.StatusNotFound, "package_not_found", "The requested package is not available."
	case errors.Is(err, ErrRevisionConflict):
		status, code, message = fiber.StatusConflict, "package_revision_conflict", "The package state changed. Refresh and try again."
	case errors.Is(err, ErrDependency):
		status, code, message = fiber.StatusConflict, "package_dependency_conflict", "Another package prevents this state change."
	case errors.Is(err, ErrNetworkActivated):
		status, code, message = fiber.StatusConflict, "package_network_activated", "Network activation controls this module on every Site in the Network."
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

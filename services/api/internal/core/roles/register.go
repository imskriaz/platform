package roles

import (
	"context"
	"errors"
	"regexp"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/httpinput"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/gofiber/fiber/v3"
)

type PlatformURLAuthority interface {
	PlatformURL(context.Context) (*string, error)
}

const LocalAuthorizedScopeKey = "admin.authorized_role_scope"

var revisionPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

func Register(app *fiber.App, service *Service, platformSettings PlatformURLAuthority) {
	admin := app.Group("/api/v1/admin/roles", auth.RequireAuthenticated)
	admin.Get("", func(c fiber.Ctx) error {
		scope, err := requestScope(c, ScopeType(strings.TrimSpace(c.Query("scope_type"))), platformSettings)
		if err != nil {
			return roleError(c, err)
		}
		value, err := service.List(c.Context(), requestActor(c), scope)
		if err != nil {
			return roleError(c, err)
		}
		return c.JSON(value)
	})
	admin.Post("", func(c fiber.Ctx) error {
		var request struct {
			ScopeType   ScopeType `json:"scope_type"`
			Key         RoleKey   `json:"key"`
			Name        string    `json:"name"`
			Description string    `json:"description"`
			BaseRoleKey RoleKey   `json:"base_role_key"`
			Default     bool      `json:"is_default"`
		}
		if err := httpinput.DecodeJSON(c.Body(), &request); err != nil {
			return roleError(c, ErrInvalidInput)
		}
		scope, err := requestScope(c, request.ScopeType, platformSettings)
		if err != nil {
			return roleError(c, err)
		}
		value, err := service.Create(c.Context(), requestActor(c), CreateInput{Scope: scope, Key: request.Key, Name: request.Name, Description: request.Description, BaseRoleKey: request.BaseRoleKey, Default: request.Default})
		if err != nil {
			return roleError(c, err)
		}
		return c.Status(fiber.StatusCreated).JSON(value)
	})
	admin.Post("/bulk-delete", func(c fiber.Ctx) error {
		var request struct {
			ScopeType ScopeType `json:"scope_type"`
			RoleKeys  []RoleKey `json:"role_keys"`
		}
		if err := httpinput.DecodeJSON(c.Body(), &request); err != nil {
			return roleError(c, ErrInvalidInput)
		}
		scope, err := requestScope(c, request.ScopeType, platformSettings)
		if err != nil {
			return roleError(c, err)
		}
		value, err := service.Delete(c.Context(), requestActor(c), BulkDeleteInput{Scope: scope, RoleKeys: request.RoleKeys})
		if err != nil {
			return roleError(c, err)
		}
		return c.JSON(value)
	})
	admin.Put("/assignments", func(c fiber.Ctx) error {
		var request struct {
			ScopeType ScopeType `json:"scope_type"`
			UserIDs   []string  `json:"user_ids"`
			RoleKey   RoleKey   `json:"role_key"`
		}
		if err := httpinput.DecodeJSON(c.Body(), &request); err != nil {
			return roleError(c, ErrInvalidInput)
		}
		scope, err := requestScope(c, request.ScopeType, platformSettings)
		if err != nil {
			return roleError(c, err)
		}
		value, err := service.BulkAssign(c.Context(), requestActor(c), BulkAssignInput{Scope: scope, UserIDs: request.UserIDs, RoleKey: request.RoleKey})
		if err != nil {
			return roleError(c, err)
		}
		return c.JSON(value)
	})
	admin.Get("/:roleKey", func(c fiber.Ctx) error {
		scope, err := requestScope(c, ScopeType(strings.TrimSpace(c.Query("scope_type"))), platformSettings)
		if err != nil {
			return roleError(c, err)
		}
		value, err := service.Get(c.Context(), requestActor(c), scope, RoleKey(c.Params("roleKey")))
		if err != nil {
			return roleError(c, err)
		}
		return c.JSON(value)
	})
	admin.Put("/:roleKey", func(c fiber.Ctx) error {
		var request struct {
			ScopeType    ScopeType          `json:"scope_type"`
			Revision     string             `json:"revision"`
			Capabilities []CapabilityUpdate `json:"capabilities"`
			Name         string             `json:"name"`
			Description  string             `json:"description"`
			BaseRoleKey  RoleKey            `json:"base_role_key"`
			Default      bool               `json:"is_default"`
		}
		if err := httpinput.DecodeJSON(c.Body(), &request); err != nil || !revisionPattern.MatchString(request.Revision) {
			return roleError(c, ErrInvalidInput)
		}
		scope, err := requestScope(c, request.ScopeType, platformSettings)
		if err != nil {
			return roleError(c, err)
		}
		value, err := service.Update(c.Context(), requestActor(c), RoleKey(c.Params("roleKey")), UpdateInput{
			Scope: scope, Revision: request.Revision, Capabilities: request.Capabilities, Name: request.Name, Description: request.Description, BaseRoleKey: request.BaseRoleKey, Default: request.Default,
		})
		if err != nil {
			return roleError(c, err)
		}
		return c.JSON(value)
	})
	admin.Delete("/:roleKey", func(c fiber.Ctx) error {
		scope, err := requestScope(c, ScopeType(strings.TrimSpace(c.Query("scope_type"))), platformSettings)
		if err != nil {
			return roleError(c, err)
		}
		_, err = service.Delete(c.Context(), requestActor(c), BulkDeleteInput{Scope: scope, RoleKeys: []RoleKey{RoleKey(c.Params("roleKey"))}})
		if err != nil {
			return roleError(c, err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
}

func RequireCapability(service *Service, capability string, action Action) fiber.Handler {
	return RequireScopeCapability(service, nil, ScopeSite, capability, action)
}

// RequireScopeCapability authorizes an API against the host-derived tenant at
// the declared administration scope. Platform scope additionally verifies that
// the current host is the configured Platform URL.
func RequireScopeCapability(service *Service, platformSettings PlatformURLAuthority, scopeType ScopeType, capability string, action Action) fiber.Handler {
	return func(c fiber.Ctx) error {
		_, ok := auth.UserFromContext(c)
		if !ok {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": fiber.Map{
				"code": "authentication_required", "message": "Sign in to continue.",
			}})
		}
		scope, err := requestScope(c, scopeType, platformSettings)
		if err != nil {
			if !errors.Is(err, ErrInvalidInput) && !errors.Is(err, ErrInvalidScope) && !errors.Is(err, ErrForbiddenScope) {
				return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
					"code": "capability_unavailable", "message": "Access verification is temporarily unavailable.",
				}})
			}
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": fiber.Map{
				"code": "capability_unavailable", "message": "This feature is not available.",
			}})
		}
		allowed, err := service.Allowed(c.Context(), requestActor(c), scope, capability, action)
		if err != nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
				"code": "capability_unavailable", "message": "Access verification is temporarily unavailable.",
			}})
		}
		if !allowed {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": fiber.Map{
				"code": "capability_required", "message": "You do not have access to this feature.",
			}})
		}
		c.Locals(LocalAuthorizedScopeKey, scope)
		return c.Next()
	}
}

func requestActor(c fiber.Ctx) Actor {
	user, _ := auth.UserFromContext(c)
	tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	return actorFromUser(user, tenant.NetworkID)
}

func actorFromUser(user auth.User, networkID string) Actor {
	return Actor{
		UserID: user.ID, NetworkID: networkID,
		PlatformAdmin: user.PlatformAdmin, NetworkAdmin: user.NetworkRole == "administrator",
	}
}

func requestScope(c fiber.Ctx, scopeType ScopeType, platformSettings PlatformURLAuthority) (Scope, error) {
	if strings.TrimSpace(c.Query("network_id")) != "" || strings.TrimSpace(c.Query("site_id")) != "" {
		return Scope{}, ErrInvalidInput
	}
	tenant, ok := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	if !ok || !tenant.Valid() {
		return Scope{}, ErrInvalidScope
	}
	scope := Scope{ScopeType: scopeType}
	switch scopeType {
	case ScopePlatform:
		if platformSettings == nil {
			return Scope{}, ErrForbiddenScope
		}
		configured, err := platformSettings.PlatformURL(c.Context())
		if err != nil {
			return Scope{}, err
		}
		if configured == nil || *configured != tenant.URL {
			return Scope{}, ErrForbiddenScope
		}
		return scope, nil
	case ScopeNetwork:
		scope.NetworkID = tenant.NetworkID
	case ScopeSite:
		scope.NetworkID, scope.SiteID = tenant.NetworkID, tenant.SiteID
	default:
		return Scope{}, ErrInvalidScope
	}
	return scope, nil
}

func roleError(c fiber.Ctx, err error) error {
	status := fiber.StatusServiceUnavailable
	code := "roles_unavailable"
	message := "Role management is temporarily unavailable."
	switch {
	case errors.Is(err, ErrInvalidInput), errors.Is(err, ErrInvalidScope):
		status, code, message = fiber.StatusBadRequest, "invalid_role_request", "Check the submitted role values and try again."
	case errors.Is(err, ErrForbiddenScope):
		status, code, message = fiber.StatusForbidden, "role_scope_forbidden", "You cannot manage roles at this scope."
	case errors.Is(err, ErrRoleNotFound):
		status, code, message = fiber.StatusNotFound, "role_not_found", "The requested role is not available."
	case errors.Is(err, ErrReservedRole):
		status, code, message = fiber.StatusForbidden, "reserved_role", "This protected role cannot be changed."
	case errors.Is(err, ErrRevisionConflict):
		status, code, message = fiber.StatusConflict, "role_revision_conflict", "The role changed. Refresh and try again."
	case errors.Is(err, ErrRoleConflict):
		status, code, message = fiber.StatusConflict, "role_key_conflict", "A role with this key already exists."
	case errors.Is(err, ErrRoleInUse):
		status, code, message = fiber.StatusConflict, "role_in_use", "Reassign users before deleting this role."
	case errors.Is(err, ErrRoleDependency):
		status, code, message = fiber.StatusConflict, "role_has_dependencies", "Change dependent roles before deleting this role."
	case errors.Is(err, ErrDefaultRole):
		status, code, message = fiber.StatusConflict, "default_role_required", "Choose another default role before deleting this role."
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

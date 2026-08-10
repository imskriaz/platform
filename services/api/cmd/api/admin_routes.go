package main

import (
	"errors"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/admin"
	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/platformdb"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/gofiber/fiber/v3"
)

func registerAdminRoutes(app *fiber.App, service *admin.Service, databaseService *platformdb.Service, contextService *authz.ContextService) {
	app.Get("/api/v1/admin/context", authz.RequireAuthenticated(), func(c fiber.Ctx) error {
		principal, ok := authz.PrincipalFromContext(c)
		if !ok {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": fiber.Map{
				"code": "authentication_required", "message": "Authentication is required.",
			}})
		}
		result, err := contextService.Get(c.Context(), adminTenant(c), principal)
		if err != nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": fiber.Map{
				"code": "admin_context_unavailable", "message": "Administrative access context is temporarily unavailable.",
			}})
		}
		return c.JSON(&result)
	})

	platform := app.Group("/api/v1/admin/platform", authz.WithAdminScope(authz.ScopePlatform))
	platform.Get("/dashboard", authz.RequireCapability(authz.PermissionDashboardRead), func(c fiber.Ctx) error {
		result, err := service.PlatformDashboard(c.Context(), adminTenant(c))
		return adminResult(c, result, err)
	})
	platform.Get("/networks", authz.RequireCapability(authz.PermissionSitesRead), func(c fiber.Ctx) error {
		result, err := service.ListPlatformNetworks(c.Context(), adminTenant(c), listInput(c))
		return adminResult(c, result, err)
	})
	platform.Post("/networks", authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		var input admin.CreatePlatformNetworkInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		result, err := service.CreatePlatformNetwork(c.Context(), adminTenant(c), input)
		if err != nil {
			return adminResult(c, result, err)
		}
		return c.Status(fiber.StatusCreated).JSON(result)
	})
	platform.Get("/sites", authz.RequireCapability(authz.PermissionSitesRead), func(c fiber.Ctx) error {
		result, err := service.ListPlatformSites(c.Context(), adminTenant(c), listInput(c))
		return adminResult(c, result, err)
	})
	platform.Post("/sites", authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		var input admin.CreatePlatformSiteInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		result, err := service.CreatePlatformSite(c.Context(), adminTenant(c), input)
		if err != nil {
			return adminResult(c, result, err)
		}
		return c.Status(fiber.StatusCreated).JSON(result)
	})
	platform.Patch("/sites/:siteId", authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("siteId")) {
			return adminBadRequest(c, "siteId must be a positive integer.")
		}
		var input admin.UpdatePlatformSiteInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		result, err := service.UpdatePlatformSite(c.Context(), adminTenant(c), c.Params("siteId"), input)
		return adminResult(c, result, err)
	})
	platform.Patch("/networks/:networkId/primary-site", authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("networkId")) {
			return adminBadRequest(c, "networkId must be a positive integer.")
		}
		var input admin.PrimarySiteInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		result, err := service.SetPrimarySite(c.Context(), adminTenant(c), c.Params("networkId"), input)
		return adminResult(c, result, err)
	})
	platform.Delete("/networks/:networkId/primary-site", authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("networkId")) {
			return adminBadRequest(c, "networkId must be a positive integer.")
		}
		result, err := service.ClearPrimarySite(c.Context(), adminTenant(c), c.Params("networkId"), c.GetRespHeader("X-Request-ID"))
		return adminResult(c, result, err)
	})
	platform.Get("/modules", authz.RequireCapability(authz.PermissionAdminModulesRead), func(c fiber.Ctx) error {
		items, err := service.ListModuleCatalogue(c.Context(), adminTenant(c))
		return adminResult(c, items, err)
	})
	platform.Get("/database", authz.RequireCapability(authz.PermissionAdminDatabaseRead), func(c fiber.Ctx) error {
		result, err := databaseService.GetReport(c.Context(), adminTenant(c), platformdb.Input{
			MigrationLimit:  queryInt(c, "migration_limit"),
			MigrationOffset: queryInt(c, "migration_offset"),
			TableLimit:      queryInt(c, "table_limit"),
			TableOffset:     queryInt(c, "table_offset"),
		})
		if err != nil {
			status := fiber.StatusServiceUnavailable
			code := "platform_database_unavailable"
			message := "Database status is temporarily unavailable."
			if errors.Is(err, platformdb.ErrInvalidScope) {
				status = fiber.StatusForbidden
				code = "invalid_admin_scope"
				message = "This operation is available only in Platform scope."
			}
			return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
		}
		return c.JSON(&result)
	})
	platform.Get("/database/tables/:table", authz.RequireCapability(authz.PermissionAdminDatabaseManage), func(c fiber.Ctx) error {
		result, err := databaseService.GetTable(c.Context(), adminTenant(c), c.Params("table"), platformdb.TableInput{
			Limit: queryInt(c, "limit"), Offset: queryInt(c, "offset"),
		})
		return platformDatabaseResult(c, result, err)
	})
	platform.Post("/database/query", authz.RequireCapability(authz.PermissionAdminDatabaseManage), func(c fiber.Ctx) error {
		var input platformdb.QueryInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		result, err := databaseService.Execute(c.Context(), adminTenant(c), input)
		return platformDatabaseResult(c, result, err)
	})

	network := app.Group("/api/v1/admin/network/:networkId",
		authz.WithAdminScope(authz.ScopeNetwork), requireAdminRouteScope(false))
	network.Get("/dashboard", authz.RequireCapability(authz.PermissionDashboardRead), func(c fiber.Ctx) error {
		result, err := service.DashboardSummary(c.Context(), adminTenant(c))
		return adminResult(c, result, err)
	})
	network.Get("/sites", authz.RequireCapability(authz.PermissionSitesRead), func(c fiber.Ctx) error {
		result, err := service.ListSites(c.Context(), adminTenant(c), listInput(c))
		return adminResult(c, result, err)
	})
	registerModuleRoutes(network, service)
	network.Get("/audit", authz.RequireCapability(authz.PermissionAdminAuditRead), func(c fiber.Ctx) error {
		result, err := service.ListAudit(c.Context(), adminTenant(c), auditFilter(c))
		return adminResult(c, result, err)
	})

	site := app.Group("/api/v1/admin/site/:siteId",
		authz.WithAdminScope(authz.ScopeSite), requireAdminRouteScope(true))
	site.Get("/dashboard", authz.RequireCapability(authz.PermissionDashboardRead), func(c fiber.Ctx) error {
		result, err := service.DashboardSummary(c.Context(), adminTenant(c))
		return adminResult(c, result, err)
	})
	site.Get("/content", authz.RequireCapability(authz.PermissionContentRead), func(c fiber.Ctx) error {
		result, err := service.ListContent(c.Context(), adminTenant(c), admin.ContentFilter{
			ListInput: listInput(c), Status: c.Query("status"), TypeKey: c.Query("type"), Search: c.Query("search"),
		})
		return adminResult(c, result, err)
	})
	site.Post("/content", authz.RequireCapability(authz.PermissionContentCreate), func(c fiber.Ctx) error {
		var input admin.CreateContentInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		result, err := service.CreateContent(c.Context(), adminTenant(c), input)
		if err != nil {
			return adminResult(c, result, err)
		}
		return c.Status(fiber.StatusCreated).JSON(result)
	})
	site.Patch("/content/:postId/status", authz.RequireCapability(authz.PermissionContentUpdate), func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("postId")) {
			return adminBadRequest(c, "postId must be a positive integer.")
		}
		var input admin.UpdateContentStatusInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		result, err := service.UpdateContentStatus(c.Context(), adminTenant(c), c.Params("postId"), input)
		return adminResult(c, result, err)
	})
	site.Post("/content/:postId/revisions/:revisionId/restore", authz.RequireCapability(authz.PermissionContentUpdate), func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("postId")) || !isPositiveID(c.Params("revisionId")) {
			return adminBadRequest(c, "postId and revisionId must be positive integers.")
		}
		var input admin.RestoreRevisionInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		result, err := service.RestoreRevision(c.Context(), adminTenant(c), c.Params("postId"), c.Params("revisionId"), input)
		return adminResult(c, result, err)
	})
	registerModuleRoutes(site, service)
	site.Get("/audit", authz.RequireCapability(authz.PermissionAdminAuditRead), func(c fiber.Ctx) error {
		result, err := service.ListAudit(c.Context(), adminTenant(c), auditFilter(c))
		return adminResult(c, result, err)
	})
}

func platformDatabaseResult(c fiber.Ctx, result any, err error) error {
	if err == nil {
		return c.JSON(result)
	}
	status := fiber.StatusServiceUnavailable
	code := "platform_database_unavailable"
	message := "Database management is temporarily unavailable."
	switch {
	case errors.Is(err, platformdb.ErrInvalidScope):
		status, code, message = fiber.StatusForbidden, "invalid_admin_scope", "This operation is available only in Platform scope."
	case errors.Is(err, platformdb.ErrInvalidInput):
		status, code, message = fiber.StatusBadRequest, "invalid_database_input", err.Error()
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

func registerModuleRoutes(group fiber.Router, service *admin.Service) {
	group.Get("/modules", authz.RequireCapability(authz.PermissionAdminModulesRead), func(c fiber.Ctx) error {
		items, err := service.ListModuleCatalogue(c.Context(), adminTenant(c))
		return adminResult(c, items, err)
	})
	group.Post("/modules/:moduleId/install", authz.RequireCapability(authz.PermissionAdminModulesManage), func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("moduleId")) {
			return adminBadRequest(c, "moduleId must be a positive integer.")
		}
		var input admin.ModuleMutationInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		result, err := service.InstallModule(c.Context(), adminTenant(c), c.Params("moduleId"), input)
		if err != nil {
			return adminResult(c, result, err)
		}
		return c.Status(fiber.StatusCreated).JSON(result)
	})
	group.Post("/module-installations/:installationId/enable", authz.RequireCapability(authz.PermissionAdminModulesManage), moduleStateHandler(service, true))
	group.Post("/module-installations/:installationId/disable", authz.RequireCapability(authz.PermissionAdminModulesManage), moduleStateHandler(service, false))
}

func moduleStateHandler(service *admin.Service, enable bool) fiber.Handler {
	return func(c fiber.Ctx) error {
		if !isPositiveID(c.Params("installationId")) {
			return adminBadRequest(c, "installationId must be a positive integer.")
		}
		var input admin.ModuleMutationInput
		if err := c.Bind().Body(&input); err != nil {
			return adminBadRequest(c, "Request body must be valid JSON.")
		}
		setCorrelationID(c, &input.CorrelationID)
		var result admin.ModuleDTO
		var err error
		if enable {
			result, err = service.EnableModule(c.Context(), adminTenant(c), c.Params("installationId"), input)
		} else {
			result, err = service.DisableModule(c.Context(), adminTenant(c), c.Params("installationId"), input)
		}
		return adminResult(c, result, err)
	}
}

func requireAdminRouteScope(site bool) fiber.Handler {
	return func(c fiber.Ctx) error {
		tenant := adminTenant(c)
		if (!site && c.Params("networkId") != tenant.NetworkID) || (site && c.Params("siteId") != tenant.SiteID) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": fiber.Map{
				"code": "admin_scope_not_found", "message": "The requested admin scope is not available.",
			}})
		}
		return c.Next()
	}
}

func adminTenant(c fiber.Ctx) tenancy.TenantContext {
	tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
	return tenant
}

func listInput(c fiber.Ctx) admin.ListInput {
	limit, _ := strconv.Atoi(c.Query("limit"))
	offset, _ := strconv.Atoi(c.Query("offset"))
	return admin.ListInput{Limit: limit, Offset: offset}
}

func queryInt(c fiber.Ctx, key string) int {
	value, _ := strconv.Atoi(c.Query(key))
	return value
}

func auditFilter(c fiber.Ctx) admin.AuditFilter {
	return admin.AuditFilter{ListInput: listInput(c), ActionKey: c.Query("action"), SubjectType: c.Query("subject_type")}
}

func setCorrelationID(c fiber.Ctx, value *string) {
	if strings.TrimSpace(*value) == "" {
		*value = c.GetRespHeader("X-Request-ID")
	}
}

func isPositiveID(value string) bool {
	id, err := strconv.ParseInt(value, 10, 64)
	return err == nil && id > 0
}

func adminBadRequest(c fiber.Ctx, message string) error {
	return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": fiber.Map{"code": "invalid_request", "message": message}})
}

func adminResult(c fiber.Ctx, result any, err error) error {
	if err == nil {
		return c.JSON(result)
	}
	status := fiber.StatusInternalServerError
	code := "admin_operation_failed"
	message := "The administrative operation could not be completed."
	switch {
	case errors.Is(err, admin.ErrInvalidInput):
		status, code, message = fiber.StatusBadRequest, "invalid_admin_input", err.Error()
	case errors.Is(err, admin.ErrContentNotFound), errors.Is(err, admin.ErrRevisionNotFound), errors.Is(err, admin.ErrModuleNotFound), errors.Is(err, admin.ErrModuleNotInstalled), errors.Is(err, admin.ErrNetworkNotFound), errors.Is(err, admin.ErrSiteNotFound):
		status, code, message = fiber.StatusNotFound, "admin_resource_not_found", "The requested resource is not available in this scope."
	case errors.Is(err, admin.ErrInvalidScope):
		status, code, message = fiber.StatusForbidden, "invalid_admin_scope", "This operation is not available in the active scope."
	case errors.Is(err, admin.ErrSiteOutsideNetwork):
		status, code, message = fiber.StatusBadRequest, "invalid_primary_site", "The primary Site must be active and belong to the selected Network."
	case errors.Is(err, admin.ErrModuleInstalled), errors.Is(err, admin.ErrInvalidTransition), errors.Is(err, admin.ErrNoStateChange), errors.Is(err, admin.ErrConcurrentUpdate), errors.Is(err, admin.ErrAlreadyExists):
		status, code, message = fiber.StatusConflict, "admin_state_conflict", err.Error()
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

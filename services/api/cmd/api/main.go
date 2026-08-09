package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/admin"
	"github.com/alumnicommons/platform/services/api/internal/authn"
	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/content"
	"github.com/alumnicommons/platform/services/api/internal/domains"
	"github.com/alumnicommons/platform/services/api/internal/identity"
	"github.com/alumnicommons/platform/services/api/internal/observability"
	"github.com/alumnicommons/platform/services/api/internal/platformdb"
	"github.com/alumnicommons/platform/services/api/internal/profiles"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/alumnicommons/platform/services/api/internal/workflows"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/logger"
	"github.com/gofiber/fiber/v3/middleware/recover"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	dbURL := os.Getenv("DATABASE_URL")
	ctx := context.Background()
	shutdownTelemetry, err := observability.Init(ctx, "alumnicommons-api")
	if err != nil {
		log.Fatalf("initialize OpenTelemetry: %v", err)
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := shutdownTelemetry(shutdownCtx); err != nil {
			log.Printf("OpenTelemetry shutdown: %v", err)
		}
	}()

	var pool *pgxpool.Pool
	if dbURL == "" {
		err = errors.New("DATABASE_URL is required")
	} else {
		pool, err = pgxpool.New(ctx, dbURL)
	}
	if err == nil && pool != nil {
		err = pool.Ping(ctx)
	}
	if err != nil {
		if pool != nil {
			pool.Close()
		}
		pool = nil
		log.Printf("Warning: AlumniCommons database is unavailable: %v", err)
	} else {
		defer pool.Close()
		log.Printf("Successfully established PostgreSQL connection pool to alumnicommons_platform")
	}

	app := fiber.New(fiber.Config{
		AppName:      "AlumniCommons Platform Modular Monolith API (10-Year Target)",
		ServerHeader: "AlumniCommons-Platform-RLS",
		BodyLimit:    2 * 1024 * 1024,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 30 * time.Second,
		IdleTimeout:  60 * time.Second,
	})

	app.Use(recover.New())
	app.Use(requestid.New(requestid.Config{Header: "X-Request-ID"}))
	app.Use(observability.FiberMiddleware("alumnicommons-api/http"))
	app.Use(logger.New())
	app.Use(tenancy.DatabaseCORS(pool))

	identitySvc := identity.NewService()
	contentSvc := content.NewService()
	workflowSvc := workflows.NewService(pool)
	domainsSvc := domains.NewService(pool)
	profileSvc := profiles.NewService(pool)
	adminSvc := admin.NewService(pool)
	adminContextSvc := authz.NewContextService(pool)
	platformDatabaseSvc := platformdb.NewService(pool)
	authnSvc := authn.NewService(pool, os.Getenv("AUTH_OTP_DEV_ECHO") == "true")

	// Health endpoint
	app.Get("/health", func(c fiber.Ctx) error {
		return c.JSON(fiber.Map{
			"status":  "ok",
			"service": "platform-api",
			"version": "2026.1-enterprise-db",
		})
	})
	app.Get("/ready", func(c fiber.Ctx) error {
		if pool == nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{
				"status": "not_ready", "checks": fiber.Map{"database": "unavailable"},
			})
		}
		if err := pool.Ping(c.Context()); err != nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{
				"status": "not_ready", "checks": fiber.Map{"database": "unavailable"},
			})
		}
		return c.JSON(fiber.Map{"status": "ready", "checks": fiber.Map{"database": "ok"}})
	})

	// Product APIs fail closed unless the hostname resolves to an active Site
	// and its parent Network.
	app.Use(tenancy.Middleware(pool))
	app.Use(authz.OptionalBearer(authz.NewDatabaseAuthenticator(pool)))
	registerAuthRoutes(app, authnSvc)
	registerAdminRoutes(app, adminSvc, platformDatabaseSvc, adminContextSvc)
	registerProfileAdminRoutes(app, profileSvc)
	registerMemberRoutes(app, pool, identitySvc, profileSvc)

	// API Info endpoint
	app.Get("/api/v1/info", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		return c.JSON(tCtx)
	})

	// Networks endpoint (Root enterprise registry)
	app.Get("/api/v1/networks", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		data, err := identitySvc.ListNetworks(c.Context(), pool, tCtx)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(data)
	})

	// Sites consume the active Platform base plus their parent Network's active
	// extension. There are deliberately no Site mutation endpoints.
	app.Get("/api/v1/profile-schema/resolved", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		resolved, err := profileSvc.GetResolvedSchema(c.Context(), tCtx)
		if err != nil {
			return c.Status(503).JSON(fiber.Map{"error": fiber.Map{
				"code": "profile_schema_unavailable", "message": "The profile schema is temporarily unavailable.",
			}})
		}
		return c.JSON(resolved)
	})

	// Sites endpoint (Tenant isolated)
	app.Get("/api/v1/sites", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		data, err := identitySvc.ListSites(c.Context(), pool, tCtx)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(data)
	})

	// Member directory: authenticated members only (member PII).
	app.Get("/api/v1/members", authz.RequireAuthenticated(), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		data, err := identitySvc.ListMembers(c.Context(), pool, tCtx)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(data)
	})

	// Fields endpoint (Dynamic schema attributes)
	app.Get("/api/v1/fields", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		data, err := identitySvc.ListFields(c.Context(), pool, tCtx)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(data)
	})

	// User endpoints: account PII requires authentication.
	app.Get("/api/v1/users", authz.RequireAuthenticated(), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		data, err := identitySvc.ListUsers(c.Context(), pool, tCtx)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(data)
	})

	app.Post("/api/v1/users", authz.WithAdminScope(authz.ScopeNetwork), authz.RequireCapability(authz.PermissionMembersManage), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		var req struct {
			Email       string `json:"email"`
			DisplayName string `json:"display_name"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return writeBindError(c)
		}
		u, err := identitySvc.CreateUser(c.Context(), pool, tCtx, req.Email, req.DisplayName)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.Status(201).JSON(u)
	})

	// Space endpoints (Tenant isolated)
	app.Get("/api/v1/spaces", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		data, err := identitySvc.ListSpaces(c.Context(), pool, tCtx)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(data)
	})

	app.Post("/api/v1/spaces", authz.WithAdminScope(authz.ScopeNetwork), authz.RequireCapability(authz.PermissionNetworkManage), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		var req struct {
			Name      string `json:"name"`
			Slug      string `json:"slug"`
			SpaceType string `json:"space_type"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return writeBindError(c)
		}
		sp, err := identitySvc.CreateSpace(c.Context(), pool, tCtx, req.Name, req.Slug, req.SpaceType)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.Status(201).JSON(sp)
	})

	// Post endpoints (Tenant isolated). Content managers see every state;
	// all other callers receive published content only.
	app.Get("/api/v1/posts", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		includeAll := false
		if principal, ok := authz.PrincipalFromContext(c); ok {
			includeAll = principal.HasCapability(authz.PermissionCMSManage, authz.Scope(tCtx.Scope), tCtx.SiteID)
		}
		data, err := contentSvc.ListPosts(c.Context(), pool, tCtx, includeAll)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(data)
	})

	app.Post("/api/v1/posts", authz.WithAdminScope(authz.ScopeSite), authz.RequireCapability(authz.PermissionCMSManage), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		var req struct {
			TypeDefID    string `json:"type_def_id"`
			Title        string `json:"title"`
			Slug         string `json:"slug"`
			BodyMarkdown string `json:"body_markdown"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return writeBindError(c)
		}
		p, err := contentSvc.CreatePost(c.Context(), pool, tCtx, req.TypeDefID, req.Title, req.Slug, req.BodyMarkdown)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.Status(201).JSON(p)
	})

	// Form submissions are a member-level action: any authenticated member of
	// the resolved Network may submit; moderation stays capability-gated.
	app.Post("/api/v1/forms/submissions", authz.RequireNetworkMember(), func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		var req struct {
			FormPostID string `json:"form_post_id"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return writeBindError(c)
		}
		sub, err := workflowSvc.SubmitForm(c.Context(), tCtx, req.FormPostID)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.Status(201).JSON(sub)
	})

	// Domain Administration endpoints (platform-level site_domain routing).
	app.Get("/api/v1/domains", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		doms, err := domainsSvc.List(c.Context())
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(doms)
	})

	// Site list for the Domains create/edit dropdowns (admin scope, all tenants).
	app.Get("/api/v1/domains/sites", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		sites, err := domainsSvc.ListSites(c.Context())
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(sites)
	})

	app.Post("/api/v1/domains", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		var req domains.DomainInput
		if err := c.Bind().Body(&req); err != nil {
			return writeBindError(c)
		}
		if req.Hostname == "" || req.SiteID == "" {
			return c.Status(400).JSON(fiber.Map{"error": fiber.Map{
				"code": "invalid_input", "message": "hostname and site_id are required",
			}})
		}
		d, err := domainsSvc.Create(c.Context(), req)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.Status(201).JSON(d)
	})

	app.Put("/api/v1/domains/:id", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		id := c.Params("id")
		var req domains.DomainUpdate
		if err := c.Bind().Body(&req); err != nil {
			return writeBindError(c)
		}
		d, err := domainsSvc.Update(c.Context(), id, req)
		if err != nil {
			return writeServiceError(c, err)
		}
		return c.JSON(d)
	})

	app.Delete("/api/v1/domains/:id", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability(authz.PermissionPlatformManage), func(c fiber.Ctx) error {
		id := c.Params("id")
		if err := domainsSvc.Delete(c.Context(), id); err != nil {
			return writeServiceError(c, err)
		}
		return c.SendStatus(204)
	})

	port := os.Getenv("API_PORT")
	if port == "" {
		port = "8080"
	}
	host := os.Getenv("API_HOST")
	if host == "" {
		host = "127.0.0.1"
	}

	log.Printf("Starting AlumniCommons Platform API on %s:%s...", host, port)
	listenErrors := make(chan error, 1)
	go func() {
		listenErrors <- app.Listen(host + ":" + port)
	}()

	shutdownSignals, stopSignals := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stopSignals()
	select {
	case err := <-listenErrors:
		if err != nil {
			log.Fatalf("Server stopped with error: %v", err)
		}
	case <-shutdownSignals.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := app.ShutdownWithContext(shutdownCtx); err != nil {
			log.Printf("API shutdown: %v", err)
		}
	}
}

// writeBindError rejects malformed request bodies without leaking parser detail.
func writeBindError(c fiber.Ctx) error {
	return c.Status(400).JSON(fiber.Map{"error": fiber.Map{
		"code": "invalid_payload", "message": "The request body is not valid JSON for this endpoint.",
	}})
}

// writeServiceError maps service errors to stable problem responses. Client-safe
// validation and not-found messages are returned; internal detail (including
// PostgreSQL errors) is logged with the request id and never exposed.
func writeServiceError(c fiber.Ctx, err error) error {
	status := 500
	code := "internal_error"
	message := "The request could not be completed."
	switch {
	case errors.Is(err, identity.ErrInvalidInput),
		errors.Is(err, content.ErrInvalidInput),
		errors.Is(err, workflows.ErrInvalidInput),
		errors.Is(err, profiles.ErrInvalidValue):
		status, code, message = 400, "invalid_input", err.Error()
	case errors.Is(err, profiles.ErrFieldReadOnly):
		status, code, message = 403, "field_read_only", err.Error()
	case errors.Is(err, content.ErrTypeNotFound),
		errors.Is(err, workflows.ErrFormNotFound),
		errors.Is(err, pgx.ErrNoRows):
		status, code, message = 404, "not_found", "The requested record does not exist."
	case errors.Is(err, content.ErrAuthorUnknown):
		status, code, message = 401, "authentication_required", "Authentication is required."
	case errors.Is(err, tenancy.ErrDatabaseUnavailable):
		status, code, message = 503, "database_unavailable", "The database is temporarily unavailable."
	default:
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			status, code, message = 409, "conflict", "A record with these unique values already exists."
		}
	}
	if status >= 500 {
		log.Printf("request %s failed: %v", c.Get("X-Request-ID"), err)
	}
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}})
}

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
	workflowSvc := workflows.NewService()
	domainsSvc := domains.NewService(pool)
	profileSvc := profiles.NewService(pool)
	adminSvc := admin.NewService(pool)
	adminContextSvc := authz.NewContextService(pool)
	platformDatabaseSvc := platformdb.NewService(pool)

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
	registerAdminRoutes(app, adminSvc, platformDatabaseSvc, adminContextSvc)
	registerProfileAdminRoutes(app, profileSvc)

	// API Info endpoint
	app.Get("/api/v1/info", func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(tCtx)
	})

	// Networks endpoint (Root enterprise registry)
	app.Get("/api/v1/networks", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		return c.JSON(identitySvc.ListNetworks(c.Context(), pool, tCtx))
	})

	// Sites consume the active Platform base plus their parent Network's active
	// extension. There are deliberately no Site mutation endpoints.
	app.Get("/api/v1/profile-schema/resolved", func(c fiber.Ctx) error {
		tCtx := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		resolved, err := profileSvc.GetResolvedSchema(c.Context(), tCtx)
		if err != nil {
			return c.Status(503).JSON(fiber.Map{"error": fiber.Map{
				"code": "profile_schema_unavailable", "message": err.Error(),
			}})
		}
		return c.JSON(resolved)
	})

	// Sites endpoint (Tenant isolated or platform wide)
	app.Get("/api/v1/sites", func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListSites(c.Context(), pool, tCtx))
	})

	// Members endpoint (Tenant isolated memberships)
	app.Get("/api/v1/members", func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListMembers(c.Context(), pool, tCtx))
	})

	// Pages endpoint (CMS page blocks)
	app.Get("/api/v1/pages", func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListPages(c.Context(), pool, tCtx))
	})

	// Fields endpoint (Dynamic schema attributes)
	app.Get("/api/v1/fields", func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListFields(c.Context(), pool, tCtx))
	})

	// User endpoints (Tenant isolated)
	app.Get("/api/v1/users", func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListUsers(c.Context(), pool, tCtx))
	})

	app.Post("/api/v1/users", authz.WithAdminScope(authz.ScopeNetwork), authz.RequireCapability("members.manage"), func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			Email       string `json:"email"`
			DisplayName string `json:"display_name"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		u, err := identitySvc.CreateUser(c.Context(), pool, tCtx, req.Email, req.DisplayName)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(u)
	})

	// Space endpoints (Tenant isolated)
	app.Get("/api/v1/spaces", func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListSpaces(c.Context(), pool, tCtx))
	})

	app.Post("/api/v1/spaces", authz.WithAdminScope(authz.ScopeNetwork), authz.RequireCapability("network.manage"), func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			Name      string `json:"name"`
			Slug      string `json:"slug"`
			SpaceType string `json:"space_type"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		sp, err := identitySvc.CreateSpace(c.Context(), pool, tCtx, req.Name, req.Slug, req.SpaceType)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(sp)
	})

	// Post endpoints (Tenant isolated)
	app.Get("/api/v1/posts", func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(contentSvc.ListPosts(c.Context(), pool, tCtx))
	})

	app.Post("/api/v1/posts", authz.WithAdminScope(authz.ScopeSite), authz.RequireCapability("cms.manage"), func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			TypeDefID    string `json:"type_def_id"`
			Title        string `json:"title"`
			Slug         string `json:"slug"`
			BodyMarkdown string `json:"body_markdown"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		p, err := contentSvc.CreatePost(c.Context(), pool, tCtx, req.TypeDefID, req.Title, req.Slug, req.BodyMarkdown)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(p)
	})

	// Form submission endpoint
	app.Post("/api/v1/forms/submissions", authz.WithAdminScope(authz.ScopeSite), authz.RequireCapability("cms.manage"), func(c fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			FormPostID string `json:"form_post_id"`
		}
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		sub, err := workflowSvc.SubmitForm(c.Context(), tCtx, req.FormPostID)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(sub)
	})

	// Domain Administration endpoints (platform-level site_domain routing).
	// site_domain has no RLS, so these are direct pool queries (superuser scope).
	app.Get("/api/v1/domains", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability("platform.manage"), func(c fiber.Ctx) error {
		doms, err := domainsSvc.List(c.Context())
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(doms)
	})

	// Site list for the Domains create/edit dropdowns (admin scope, all tenants).
	app.Get("/api/v1/domains/sites", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability("platform.manage"), func(c fiber.Ctx) error {
		sites, err := domainsSvc.ListSites(c.Context())
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(sites)
	})

	app.Post("/api/v1/domains", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability("platform.manage"), func(c fiber.Ctx) error {
		var req domains.DomainInput
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		if req.Hostname == "" || req.SiteID == "" {
			return c.Status(400).JSON(fiber.Map{"error": "hostname and site_id are required"})
		}
		d, err := domainsSvc.Create(c.Context(), req)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(d)
	})

	app.Put("/api/v1/domains/:id", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability("platform.manage"), func(c fiber.Ctx) error {
		id := c.Params("id")
		var req domains.DomainUpdate
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		d, err := domainsSvc.Update(c.Context(), id, req)
		if err != nil {
			return c.Status(404).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(d)
	})

	app.Delete("/api/v1/domains/:id", authz.WithAdminScope(authz.ScopePlatform), authz.RequireCapability("platform.manage"), func(c fiber.Ctx) error {
		id := c.Params("id")
		if err := domainsSvc.Delete(c.Context(), id); err != nil {
			return c.Status(404).JSON(fiber.Map{"error": err.Error()})
		}
		return c.SendStatus(204)
	})

	port := os.Getenv("API_PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("Starting AlumniCommons Platform API on port %s...", port)
	listenErrors := make(chan error, 1)
	go func() {
		listenErrors <- app.Listen(":" + port)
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

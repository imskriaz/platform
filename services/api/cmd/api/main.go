package main

import (
	"context"
	"log"
	"os"

	"github.com/alumnicommons/platform/services/api/internal/content"
	"github.com/alumnicommons/platform/services/api/internal/domains"
	"github.com/alumnicommons/platform/services/api/internal/identity"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/alumnicommons/platform/services/api/internal/workflows"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	dbURL := os.Getenv("ALUMNICOMMONS_DATABASE_URL")
	if dbURL == "" {
		// Temporary one-release compatibility alias.
		dbURL = os.Getenv("NEXUS_DATABASE_URL")
	}
	if dbURL == "" {
		dbURL = "postgres://alumnicommons:alumnicommons_password@localhost:5432/alumnicommons_platform?sslmode=disable"
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Printf("Warning: Unable to connect to database at %s: %v. Falling back to default seeding mode.", dbURL, err)
	} else {
		log.Printf("Successfully established PostgreSQL connection pool to alumnicommons_platform")
	}

	app := fiber.New(fiber.Config{
		AppName:      "AlumniCommons Platform Modular Monolith API (10-Year Target)",
		ServerHeader: "AlumniCommons-Platform-RLS",
	})

	app.Use(recover.New())
	app.Use(logger.New())
	app.Use(cors.New(cors.Config{
		AllowOriginsFunc: func(origin string) bool {
			return true
		},
		AllowOrigins:     "http://localhost:3000, http://127.0.0.1:3000, http://localhost:3001, http://127.0.0.1:3001, http://alpha.localhost:3000, http://beta.localhost:3000, http://localhost:5173",
		AllowHeaders:     "Origin, Content-Type, Accept, Authorization, X-Request-ID",
		AllowMethods:     "GET, POST, PUT, DELETE, OPTIONS",
		AllowCredentials: true,
	}))

	identitySvc := identity.NewService()
	contentSvc := content.NewService()
	workflowSvc := workflows.NewService()
	domainsSvc := domains.NewService(pool)

	// Health endpoint
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{
			"status":  "ok",
			"service": "platform-api",
			"version": "2026.1-enterprise-db",
		})
	})

	// Product APIs fail closed unless the hostname resolves to an active Site
	// and its parent Network.
	app.Use(tenancy.Middleware(pool))

	// API Info endpoint
	app.Get("/api/v1/info", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(tCtx)
	})

	// Networks endpoint (Root enterprise registry)
	app.Get("/api/v1/networks", func(c *fiber.Ctx) error {
		return c.JSON(identitySvc.ListNetworks(c.UserContext(), pool))
	})

	// Sites endpoint (Tenant isolated or platform wide)
	app.Get("/api/v1/sites", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListSites(c.UserContext(), pool, tCtx))
	})

	// Members endpoint (Tenant isolated memberships)
	app.Get("/api/v1/members", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListMembers(c.UserContext(), pool, tCtx))
	})

	// Pages endpoint (CMS page blocks)
	app.Get("/api/v1/pages", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListPages(c.UserContext(), pool, tCtx))
	})

	// Fields endpoint (Dynamic schema attributes)
	app.Get("/api/v1/fields", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListFields(c.UserContext(), pool, tCtx))
	})

	// User endpoints (Tenant isolated)
	app.Get("/api/v1/users", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListUsers(c.UserContext(), pool, tCtx))
	})

	app.Post("/api/v1/users", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			Email       string `json:"email"`
			DisplayName string `json:"display_name"`
		}
		if err := c.BodyParser(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		u, err := identitySvc.CreateUser(c.UserContext(), pool, tCtx, req.Email, req.DisplayName)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(u)
	})

	// Space endpoints (Tenant isolated)
	app.Get("/api/v1/spaces", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(identitySvc.ListSpaces(c.Context(), pool, tCtx))
	})

	app.Post("/api/v1/spaces", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			Name      string `json:"name"`
			Slug      string `json:"slug"`
			SpaceType string `json:"space_type"`
		}
		if err := c.BodyParser(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		sp, err := identitySvc.CreateSpace(c.UserContext(), pool, tCtx, req.Name, req.Slug, req.SpaceType)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(sp)
	})

	// Post endpoints (Tenant isolated)
	app.Get("/api/v1/posts", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		return c.JSON(contentSvc.ListPosts(c.Context(), pool, tCtx))
	})

	app.Post("/api/v1/posts", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			TypeDefID    string `json:"type_def_id"`
			Title        string `json:"title"`
			Slug         string `json:"slug"`
			BodyMarkdown string `json:"body_markdown"`
		}
		if err := c.BodyParser(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		p, err := contentSvc.CreatePost(c.UserContext(), pool, tCtx, req.TypeDefID, req.Title, req.Slug, req.BodyMarkdown)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(p)
	})

	// Form submission endpoint
	app.Post("/api/v1/forms/submissions", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			FormPostID string `json:"form_post_id"`
		}
		if err := c.BodyParser(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		sub, err := workflowSvc.SubmitForm(c.UserContext(), tCtx, req.FormPostID)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(sub)
	})

	// Domain Administration endpoints (platform-level site_domain routing).
	// site_domain has no RLS, so these are direct pool queries (superuser scope).
	app.Get("/api/v1/domains", func(c *fiber.Ctx) error {
		doms, err := domainsSvc.List(c.UserContext())
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(doms)
	})

	// Site list for the Domains create/edit dropdowns (admin scope, all tenants).
	app.Get("/api/v1/domains/sites", func(c *fiber.Ctx) error {
		sites, err := domainsSvc.ListSites(c.UserContext())
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(sites)
	})

	app.Post("/api/v1/domains", func(c *fiber.Ctx) error {
		var req domains.DomainInput
		if err := c.BodyParser(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		if req.Hostname == "" || req.SiteID == "" {
			return c.Status(400).JSON(fiber.Map{"error": "hostname and site_id are required"})
		}
		d, err := domainsSvc.Create(c.UserContext(), req)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(d)
	})

	app.Put("/api/v1/domains/:id", func(c *fiber.Ctx) error {
		id := c.Params("id")
		var req domains.DomainUpdate
		if err := c.BodyParser(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
		}
		d, err := domainsSvc.Update(c.UserContext(), id, req)
		if err != nil {
			return c.Status(404).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(d)
	})

	app.Delete("/api/v1/domains/:id", func(c *fiber.Ctx) error {
		id := c.Params("id")
		if err := domainsSvc.Delete(c.UserContext(), id); err != nil {
			return c.Status(404).JSON(fiber.Map{"error": err.Error()})
		}
		return c.SendStatus(204)
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("Starting AlumniCommons Platform API on port %s...", port)
	if err := app.Listen(":" + port); err != nil {
		log.Fatalf("Server stopped with error: %v", err)
	}
}

package main

import (
	"context"
	"log"
	"os"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nexus-platform/platform/services/api/internal/content"
	"github.com/nexus-platform/platform/services/api/internal/dbadmin"
	"github.com/nexus-platform/platform/services/api/internal/identity"
	"github.com/nexus-platform/platform/services/api/internal/tenancy"
	"github.com/nexus-platform/platform/services/api/internal/workflows"
)

func main() {
	dbURL := os.Getenv("NEXUS_DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://postgres@localhost:5432/nexus_platform?sslmode=disable"
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Printf("Warning: Unable to connect to database at %s: %v. Falling back to default seeding mode.", dbURL, err)
	} else {
		log.Printf("Successfully established PostgreSQL connection pool to nexus_platform")
	}

	app := fiber.New(fiber.Config{
		AppName:      "Nexus Platform Modular Monolith API (10-Year Target)",
		ServerHeader: "Nexus-Platform-RLS",
	})

	app.Use(recover.New())
	app.Use(logger.New())
	app.Use(cors.New(cors.Config{
		AllowOriginsFunc: func(origin string) bool {
			return true
		},
		AllowOrigins:     "http://localhost:3000, http://127.0.0.1:3000, http://localhost:3001, http://127.0.0.1:3001, http://alpha.localhost:3000, http://beta.localhost:3000, http://localhost:5173",
		AllowHeaders:     "Origin, Content-Type, Accept, Authorization, X-Tenant-Domain, X-Network-ID",
		AllowMethods:     "GET, POST, PUT, DELETE, OPTIONS",
		AllowCredentials: true,
	}))

	// Tenancy resolution middleware with database pool
	app.Use(tenancy.Middleware(pool))

	identitySvc := identity.NewService()
	contentSvc := content.NewService()
	workflowSvc := workflows.NewService()
	dbAdminSvc := dbadmin.NewService(pool)

	// Health endpoint
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{
			"status":  "ok",
			"service": "platform-api",
			"version": "2026.1-enterprise-db",
		})
	})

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

	// Database Administration endpoints (Superuser & Tenant RLS Aware)
	app.Get("/api/v1/database/tables", func(c *fiber.Ctx) error {
		return c.JSON(dbAdminSvc.ListTables())
	})

	app.Get("/api/v1/database/tables/:tableName/records", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		tableName := c.Params("tableName")
		return c.JSON(dbAdminSvc.GetRecords(tCtx, tableName))
	})

	app.Post("/api/v1/database/tables/:tableName/records", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		tableName := c.Params("tableName")
		var record dbadmin.TableRecord
		if err := c.BodyParser(&record); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid JSON record payload"})
		}
		created, err := dbAdminSvc.CreateRecord(tCtx, tableName, record)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(201).JSON(created)
	})

	app.Put("/api/v1/database/tables/:tableName/records/:id", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		tableName := c.Params("tableName")
		id := c.Params("id")
		var updates dbadmin.TableRecord
		if err := c.BodyParser(&updates); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid JSON updates payload"})
		}
		updated, err := dbAdminSvc.UpdateRecord(tCtx, tableName, id, updates)
		if err != nil {
			return c.Status(404).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(updated)
	})

	app.Delete("/api/v1/database/tables/:tableName/records/:id", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		tableName := c.Params("tableName")
		id := c.Params("id")
		if err := dbAdminSvc.DeleteRecord(tCtx, tableName, id); err != nil {
			return c.Status(404).JSON(fiber.Map{"error": err.Error()})
		}
		return c.SendStatus(204)
	})

	app.Post("/api/v1/database/query", func(c *fiber.Ctx) error {
		tCtx := c.Locals("tenant").(tenancy.TenantContext)
		var req struct {
			Query string `json:"query"`
		}
		if err := c.BodyParser(&req); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid query payload"})
		}
		res, err := dbAdminSvc.ExecuteSqlQuery(tCtx, req.Query)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(res)
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("Starting Nexus Platform API on port %s...", port)
	if err := app.Listen(":" + port); err != nil {
		log.Fatalf("Server stopped with error: %v", err)
	}
}

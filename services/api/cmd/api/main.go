package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/admin"
	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/database"
	"github.com/alumnicommons/platform/services/api/internal/core/fields"
	"github.com/alumnicommons/platform/services/api/internal/core/networks"
	"github.com/alumnicommons/platform/services/api/internal/core/observability"
	corepackages "github.com/alumnicommons/platform/services/api/internal/core/packages"
	"github.com/alumnicommons/platform/services/api/internal/core/post"
	"github.com/alumnicommons/platform/services/api/internal/core/settings"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/alumnicommons/platform/services/api/internal/core/users"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/logger"
	"github.com/gofiber/fiber/v3/middleware/recover"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	ctx := context.Background()
	pool, err := openDatabase(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatalf("connect database: %v", err)
	}
	defer pool.Close()
	shutdownTelemetry, err := observability.Init(ctx, "alumnicommons-api")
	if err != nil {
		log.Fatalf("initialize telemetry: %v", err)
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = shutdownTelemetry(shutdownCtx)
	}()

	app := fiber.New(fiber.Config{
		AppName:      "AlumniCommons Core API",
		ServerHeader: "AlumniCommons-Core",
		BodyLimit:    2 * 1024 * 1024,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 30 * time.Second,
		IdleTimeout:  60 * time.Second,
		TrustProxy:   true,
		TrustProxyConfig: fiber.TrustProxyConfig{
			Loopback: true,
			Private:  true,
		},
	})
	app.Use(recover.New(), requestid.New(requestid.Config{Header: "X-Request-ID"}), observability.FiberMiddleware("alumnicommons-api/http"), logger.New(), tenancy.DatabaseCORS(pool))
	app.Get("/health", func(c fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "platform-api"})
	})
	app.Get("/ready", func(c fiber.Ctx) error {
		if err := pool.Ping(c.Context()); err != nil {
			return c.Status(503).JSON(fiber.Map{"status": "not_ready"})
		}
		return c.JSON(fiber.Map{"status": "ready"})
	})
	app.Use(tenancy.Middleware(pool))
	settingsService := settings.NewService(settings.NewRepository(pool))
	authService, err := auth.NewService(
		pool,
		os.Getenv("AUTH_OTP_DEV_ECHO") == "true",
		os.Getenv("AUTH_OTP_PEPPER"),
		settingsService,
	)
	if err != nil {
		log.Fatalf("configure authentication: %v", err)
	}
	app.Use(auth.Optional(authService))
	auth.Register(app, authService)
	app.Get("/api/v1/info", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		return c.JSON(tenant)
	})
	users.Register(app, users.NewRepository(pool))
	networks.Register(app, networks.NewRepository(pool))
	fields.Register(app, fields.NewRepository(pool))
	post.Register(app, post.NewRepository(pool))
	corepackages.Register(app, corepackages.NewRepository(pool))
	settings.Register(app, settingsService)
	admin.Register(app, admin.NewRepository(pool), database.NewService(pool))

	host := os.Getenv("API_HOST")
	if host == "" {
		host = "127.0.0.1"
	}
	port := os.Getenv("API_PORT")
	if port == "" {
		port = "8080"
	}
	errorsChannel := make(chan error, 1)
	go func() { errorsChannel <- app.Listen(host + ":" + port) }()
	shutdown, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	select {
	case err := <-errorsChannel:
		if err != nil {
			log.Fatal(err)
		}
	case <-shutdown.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = app.ShutdownWithContext(shutdownCtx)
	}
}

func openDatabase(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	if databaseURL == "" {
		return nil, errors.New("DATABASE_URL is required")
	}
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

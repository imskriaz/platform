package main

import (
	"context"
	"errors"
	"log"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/admin"
	"github.com/alumnicommons/platform/services/api/internal/core/assets"
	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	corecache "github.com/alumnicommons/platform/services/api/internal/core/cache"
	"github.com/alumnicommons/platform/services/api/internal/core/database"
	"github.com/alumnicommons/platform/services/api/internal/core/fields"
	"github.com/alumnicommons/platform/services/api/internal/core/networks"
	"github.com/alumnicommons/platform/services/api/internal/core/observability"
	corepackages "github.com/alumnicommons/platform/services/api/internal/core/packages"
	"github.com/alumnicommons/platform/services/api/internal/core/post"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/settings"
	"github.com/alumnicommons/platform/services/api/internal/core/taxonomy"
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
	platformURL, err := configuredPlatformURL(os.Getenv("PLATFORM_URL"))
	if err != nil {
		log.Fatalf("configure Platform URL: %v", err)
	}
	pool, err := openDatabase(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatalf("connect database: %v", err)
	}
	defer pool.Close()
	validationCtx, cancelValidation := context.WithTimeout(ctx, 3*time.Second)
	err = validatePlatformSite(validationCtx, pool, platformURL)
	cancelValidation()
	if err != nil {
		log.Fatalf("validate Platform URL: %v", err)
	}
	tenantResolver, closeTenantCache := openTenantResolver(ctx, pool, os.Getenv("VALKEY_URL"))
	defer closeTenantCache()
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
		BodyLimit:    12 * 1024 * 1024,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 30 * time.Second,
		IdleTimeout:  60 * time.Second,
		TrustProxy:   true,
		TrustProxyConfig: fiber.TrustProxyConfig{
			Loopback: true,
		},
	})
	app.Use(recover.New(), requestid.New(requestid.Config{Header: "X-Request-ID"}), observability.FiberMiddleware("alumnicommons-api/http"), logger.New(), tenancy.DatabaseCORS(tenantResolver))
	app.Get("/health", func(c fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "platform-api"})
	})
	app.Get("/ready", func(c fiber.Ctx) error {
		readyCtx, cancel := context.WithTimeout(c.Context(), 2*time.Second)
		defer cancel()
		if err := pool.Ping(readyCtx); err != nil {
			return c.Status(503).JSON(fiber.Map{"status": "not_ready"})
		}
		return c.JSON(fiber.Map{"status": "ready"})
	})
	app.Use(tenancy.Middleware(tenantResolver))
	authService, err := auth.NewService(
		pool,
		tenantResolver,
		os.Getenv("AUTH_OTP_DEV_ECHO") == "true",
		os.Getenv("AUTH_OTP_PEPPER"),
	)
	if err != nil {
		log.Fatalf("configure authentication: %v", err)
	}
	app.Use(auth.Optional(authService))
	auth.Register(app, authService)
	packageCatalog, err := corepackages.NewCatalog(corepackages.EnglishLanguage(), corepackages.BanglaLanguage())
	if err != nil {
		log.Fatalf("configure package catalog: %v", err)
	}
	packageService := corepackages.NewService(packageCatalog, corepackages.NewRepository(pool))
	postTypeRegistry, err := post.NewPostTypeRegistry(packageCatalog.PostTypeContributions()...)
	if err != nil {
		log.Fatalf("configure post type registry: %v", err)
	}
	settingsService := settings.NewService(settings.NewRepository(pool, tenantResolver), platformURL)
	roleRegistry, err := roles.NewRegistry(packageCatalog.RoleContributions()...)
	if err != nil {
		log.Fatalf("configure role capability registry: %v", err)
	}
	roleService := roles.NewService(roleRegistry, roles.NewRepository(pool))
	assetObjects, err := assets.NewFileStore(os.Getenv("ASSET_STORAGE_ROOT"))
	if err != nil {
		log.Fatalf("configure asset storage: %v", err)
	}
	assetService := assets.NewService(assets.NewRepository(pool), assetObjects)
	app.Get("/api/v1/info", func(c fiber.Ctx) error {
		tenant, _ := c.Locals(tenancy.LocalKey).(tenancy.TenantContext)
		return c.JSON(tenant)
	})
	users.Register(app, users.NewRepository(pool), roleService)
	networks.Register(app, networks.NewRepository(pool))
	fields.Register(app, fields.NewRepository(pool))
	postRepository := post.NewRepository(pool)
	post.Register(app, post.NewService(postRepository, roleService, packageService, settingsService, postTypeRegistry))
	taxonomyRepository := taxonomy.NewRepository(pool)
	taxonomy.Register(app, taxonomy.NewService(taxonomyRepository, roleService, postTypeRegistry))
	assets.Register(app, assetService, roleService)
	corepackages.Register(app, packageService, packageCatalog, roleService, settingsService)
	roles.Register(app, roleService, settingsService)
	settings.Register(app, settingsService, roleService)
	admin.Register(app, admin.NewRepository(pool, tenantResolver, platformURL), database.NewService(pool), settingsService, roleService)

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

func configuredPlatformURL(raw string) (string, error) {
	if raw == "" {
		return "", errors.New("PLATFORM_URL is required")
	}
	canonical, err := settings.NormalizePlatformURL(raw)
	if err != nil {
		return "", errors.New("PLATFORM_URL must be a valid root Site URL")
	}
	if canonical != raw {
		return "", errors.New("PLATFORM_URL must be canonical")
	}
	return canonical, nil
}

func validatePlatformSite(ctx context.Context, pool *pgxpool.Pool, platformURL string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenancy.TenantContext{}, true); err != nil {
		return err
	}
	var valid bool
	err = tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM sites
			JOIN networks ON networks.id = sites.network_id
			WHERE sites.url = $1
			  AND sites.is_primary
			  AND site_url_path_prefix(sites.url) = '/'
			  AND sites.status = 'active'
			  AND networks.status = 'active'
		)`, platformURL).Scan(&valid)
	if err != nil {
		return err
	}
	if !valid {
		return errors.New("PLATFORM_URL must identify an active root Site in an active Network")
	}
	return tx.Commit(ctx)
}

func openTenantResolver(
	ctx context.Context,
	pool *pgxpool.Pool,
	valkeyURL string,
) (*tenancy.Resolver, func()) {
	var remote corecache.Remote
	var valkeyClient *corecache.Valkey
	if strings.TrimSpace(valkeyURL) != "" {
		client, err := corecache.NewValkey(valkeyURL)
		if err != nil {
			log.Printf("Valkey tenant cache disabled: %v", err)
		} else {
			pingContext, cancel := context.WithTimeout(ctx, 2*time.Second)
			err = client.Ping(pingContext)
			cancel()
			if err != nil {
				client.Close()
				log.Printf("Valkey tenant cache unavailable; using process cache: %v", err)
			} else {
				valkeyClient = client
				remote = client
			}
		}
	}
	resolutionCache := corecache.NewLayered[tenancy.RouteIndex](
		"tenant-resolution",
		2048,
		time.Second,
		5*time.Minute,
		remote,
	)
	closeCache := func() {
		resolutionCache.Close()
		if valkeyClient != nil {
			valkeyClient.Close()
		}
	}
	return tenancy.NewResolver(pool, resolutionCache), closeCache
}

func openDatabase(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	config, err := databasePoolConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	connectCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(connectCtx, config)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(connectCtx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

func databasePoolConfig(databaseURL string) (*pgxpool.Config, error) {
	if databaseURL == "" {
		return nil, errors.New("DATABASE_URL is required")
	}
	config, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	if !poolMaxConnsExplicit(databaseURL) {
		config.MaxConns = 8
	}
	return config, nil
}

func poolMaxConnsExplicit(databaseURL string) bool {
	if parsed, err := url.Parse(databaseURL); err == nil && parsed.Scheme != "" {
		if _, present := parsed.Query()["pool_max_conns"]; present {
			return true
		}
	}
	for _, field := range strings.Fields(databaseURL) {
		key, _, found := strings.Cut(field, "=")
		if found && key == "pool_max_conns" {
			return true
		}
	}
	return false
}

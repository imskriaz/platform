package tenancy

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	LocalKey       = "tenant"
	SitePathHeader = "X-AlumniCommons-Site-Path"
)

const resolutionTimeout = 3 * time.Second

type SiteSurface string

const (
	SiteSurfaceMember  SiteSurface = "member"
	SiteSurfaceWebsite SiteSurface = "website"
)

var (
	ErrDatabaseUnavailable = errors.New("tenant registry is unavailable")
	ErrUnknownSiteURL      = errors.New("no active Site is mapped to this URL")
)

// TenantContext is resolved from the effective request URL. URL is the sole
// durable Site address; Origin and PathPrefix are verified derived values.
// UserID is populated by authentication middleware and never selected by a client.
type TenantContext struct {
	NetworkID   string      `json:"network_id"`
	NetworkName string      `json:"network_name"`
	SiteID      string      `json:"site_id"`
	SiteName    string      `json:"site_name"`
	UserID      string      `json:"user_id,omitempty"`
	URL         string      `json:"url"`
	Origin      string      `json:"-"`
	PathPrefix  string      `json:"-"`
	Scope       string      `json:"scope"`
	Surface     SiteSurface `json:"surface"`
}

func (t TenantContext) Valid() bool {
	return t.NetworkID != "" && t.SiteID != "" && t.URL != "" &&
		t.Origin != "" && t.PathPrefix != ""
}

// NormalizeRequestPath validates a path used for longest-prefix Site routing.
// It does not clean hostile path syntax into a different tenant address.
func NormalizeRequestPath(raw string) (string, error) {
	value := strings.TrimSpace(raw)
	if value == "" {
		return "/", nil
	}
	if len(value) > MaxSiteURLLength || !strings.HasPrefix(value, "/") ||
		strings.ContainsAny(value, "?#\\%") || containsNonURLASCII(value) {
		return "", ErrUnknownSiteURL
	}
	for _, segment := range strings.Split(value, "/") {
		if segment == "." || segment == ".." {
			return "", ErrUnknownSiteURL
		}
	}
	return value, nil
}

// Middleware resolves effective scheme+authority+path -> Site -> Network.
// Client-supplied headers never select an origin.
func Middleware(pool *pgxpool.Pool) fiber.Handler {
	return func(c fiber.Ctx) error {
		if resolved, ok := c.Locals(LocalKey).(TenantContext); ok && resolved.Valid() {
			return c.Next()
		}
		requestOrigin, err := NormalizeRequestOrigin(
			c.Scheme()+"://"+c.Host(), c.Scheme(), c.Host(),
		)
		if err != nil {
			return tenantResolutionError(c, ErrUnknownSiteURL)
		}
		requestPath := c.Path()
		if forwardedPath := c.Get(SitePathHeader); forwardedPath != "" {
			requestPath = forwardedPath
			c.Append(fiber.HeaderVary, SitePathHeader)
		}
		tenant, err := ResolveByURL(c.Context(), pool, requestOrigin, requestPath)
		if err != nil {
			return tenantResolutionError(c, err)
		}
		c.Locals(LocalKey, tenant)
		return c.Next()
	}
}

func tenantResolutionError(c fiber.Ctx, err error) error {
	status := http.StatusMisdirectedRequest
	code := "unknown_site_url"
	message := "This Site URL is invalid or inactive."
	if errors.Is(err, ErrDatabaseUnavailable) {
		status = http.StatusServiceUnavailable
		code = "tenant_registry_unavailable"
		message = "Site verification is temporarily unavailable."
	}
	return c.Status(status).JSON(fiber.Map{
		"error": fiber.Map{"code": code, "message": message},
	})
}

func ResolveByURL(ctx context.Context, pool *pgxpool.Pool, rawOrigin, rawPath string) (TenantContext, error) {
	if pool == nil {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	origin, err := ParseAbsoluteSiteURL(rawOrigin)
	if err != nil || origin.PathPrefix != "/" || origin.URL != origin.Origin {
		return TenantContext{}, ErrUnknownSiteURL
	}
	requestPath, err := NormalizeRequestPath(rawPath)
	if err != nil {
		return TenantContext{}, err
	}
	queryContext, cancel := context.WithTimeout(ctx, resolutionTimeout)
	defer cancel()
	row, err := dbgen.New(pool).ResolveActiveSiteByURL(queryContext, dbgen.ResolveActiveSiteByURLParams{
		RequestOrigin: origin.Origin,
		RequestPath:   requestPath,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return TenantContext{}, ErrUnknownSiteURL
		}
		return TenantContext{}, fmt.Errorf("%w: %v", ErrDatabaseUnavailable, err)
	}
	stored, err := ParseAbsoluteSiteURL(row.Url)
	if err != nil || stored.URL != row.Url || stored.Origin != row.Origin ||
		stored.PathPrefix != row.PathPrefix || stored.Origin != origin.Origin {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	return TenantContext{
		NetworkID: row.NetworkID, NetworkName: row.NetworkName,
		SiteID: row.SiteID, SiteName: row.SiteName,
		URL: row.Url, Origin: row.Origin, PathPrefix: row.PathPrefix,
		Scope: "site", Surface: SiteSurface(row.SiteSurface),
	}, nil
}

// SetTransactionContext attaches the tenant GUCs to an open transaction.
func SetTransactionContext(ctx context.Context, tx pgx.Tx, tenant TenantContext, platformAdmin bool) error {
	settings := []struct{ key, value string }{
		{"app.network_id", tenant.NetworkID},
		{"app.site_id", tenant.SiteID},
		{"app.user_id", tenant.UserID},
		{"app.is_platform_admin", fmt.Sprintf("%t", platformAdmin)},
	}
	for _, setting := range settings {
		if _, err := tx.Exec(ctx, `SELECT set_config($1, $2, true)`, setting.key, setting.value); err != nil {
			return fmt.Errorf("set tenant transaction context %s: %w", setting.key, err)
		}
	}
	return nil
}

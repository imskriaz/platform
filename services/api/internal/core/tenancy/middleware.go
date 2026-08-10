package tenancy

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const LocalKey = "tenant"

const resolutionTimeout = time.Second

type SiteSurface string

const (
	SiteSurfaceMember  SiteSurface = "member"
	SiteSurfaceWebsite SiteSurface = "website"
)

var (
	ErrDatabaseUnavailable = errors.New("tenant registry is unavailable")
	ErrUnknownAddress      = errors.New("no active site is mapped to this address")
)

// TenantContext is resolved by the server from the verified site hostname.
// UserID is populated by authentication middleware; callers cannot select it.
type TenantContext struct {
	NetworkID   string      `json:"network_id"`
	NetworkName string      `json:"network_name"`
	SiteID      string      `json:"site_id"`
	SiteName    string      `json:"site_name"`
	UserID      string      `json:"user_id,omitempty"`
	Hostname    string      `json:"hostname"`
	PathPrefix  string      `json:"path_prefix"`
	Scope       string      `json:"scope"`
	Surface     SiteSurface `json:"surface"`
}

func (t TenantContext) Valid() bool {
	return t.NetworkID != "" && t.SiteID != "" && t.Hostname != "" && t.PathPrefix != ""
}

// NormalizePath produces the canonical URL path used by Site routing. It
// ignores query/fragment data, collapses duplicate separators, and retains '/'
// as the root Site address.
func NormalizePath(raw string) string {
	value := strings.TrimSpace(raw)
	if value == "" {
		return "/"
	}
	if index := strings.IndexAny(value, "?#"); index >= 0 {
		value = value[:index]
	}
	if !strings.HasPrefix(value, "/") {
		value = "/" + value
	}
	parts := strings.FieldsFunc(value, func(r rune) bool { return r == '/' })
	if len(parts) == 0 {
		return "/"
	}
	return "/" + strings.Join(parts, "/")
}

// NormalizeHost lowercases hostnames, removes ports and trailing dots, and never
// accepts a path or scheme.
func NormalizeHost(raw string) string {
	host := strings.ToLower(strings.TrimSpace(raw))
	if parsed, _, err := net.SplitHostPort(host); err == nil {
		host = parsed
	} else if strings.Count(host, ":") == 1 {
		host = strings.SplitN(host, ":", 2)[0]
	}
	return strings.TrimSuffix(host, ".")
}

// Middleware resolves hostname -> Site -> Network. X-Tenant-Domain is accepted
// only when an explicitly trusted local proxy mode is enabled.
func Middleware(pool *pgxpool.Pool) fiber.Handler {
	return func(c fiber.Ctx) error {
		if resolved, ok := c.Locals(LocalKey).(TenantContext); ok && resolved.Valid() {
			return c.Next()
		}
		host := c.Hostname()
		if os.Getenv("TRUST_TENANT_HEADER") == "true" {
			if forwarded := c.Get("X-Tenant-Domain"); forwarded != "" {
				host = forwarded
			}
		}

		requestPath := c.Path()
		if forwardedPath := c.Get("X-AlumniCommons-Site-Path"); forwardedPath != "" {
			requestPath = forwardedPath
		}

		tenant, err := ResolveByAddress(c.Context(), pool, host, requestPath)
		if err != nil {
			status := http.StatusMisdirectedRequest
			code := "unknown_site_address"
			message := "This domain is invalid or inactive."
			if errors.Is(err, ErrDatabaseUnavailable) {
				status = http.StatusServiceUnavailable
				code = "tenant_registry_unavailable"
				message = "Domain verification is temporarily unavailable."
			}
			return c.Status(status).JSON(fiber.Map{
				"error": fiber.Map{"code": code, "message": message},
			})
		}

		c.Locals(LocalKey, tenant)
		return c.Next()
	}
}

func ResolveByAddress(ctx context.Context, pool *pgxpool.Pool, rawHost, rawPath string) (TenantContext, error) {
	if pool == nil {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	host := NormalizeHost(rawHost)
	if host == "" || strings.ContainsAny(host, "/\\") {
		return TenantContext{}, ErrUnknownAddress
	}
	requestPath := NormalizePath(rawPath)
	queryContext, cancel := context.WithTimeout(ctx, resolutionTimeout)
	defer cancel()

	row, err := dbgen.New(pool).ResolveActiveSiteByAddress(queryContext, dbgen.ResolveActiveSiteByAddressParams{
		Hostname: host, RequestPath: requestPath,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return TenantContext{}, ErrUnknownAddress
		}
		return TenantContext{}, fmt.Errorf("%w: %v", ErrDatabaseUnavailable, err)
	}
	tenant := TenantContext{
		NetworkID:   row.NetworkID,
		SiteID:      row.SiteID,
		NetworkName: row.NetworkName,
		SiteName:    row.SiteName,
		Surface:     SiteSurface(row.SiteSurface),
		PathPrefix:  row.PathPrefix,
	}
	tenant.Hostname = host
	tenant.Scope = "site"
	return tenant, nil
}

// ActiveSiteHostname verifies CORS origins without selecting a Site path. An
// Origin header intentionally contains no path, while tenant resolution does.
func ActiveSiteHostname(ctx context.Context, pool *pgxpool.Pool, rawHost string) (bool, error) {
	if pool == nil {
		return false, ErrDatabaseUnavailable
	}
	host := NormalizeHost(rawHost)
	if host == "" || strings.ContainsAny(host, "/\\") {
		return false, nil
	}
	queryContext, cancel := context.WithTimeout(ctx, resolutionTimeout)
	defer cancel()
	active, err := dbgen.New(pool).ActiveSiteHostnameExists(queryContext, host)
	if err != nil {
		return false, fmt.Errorf("%w: %v", ErrDatabaseUnavailable, err)
	}
	return active, nil
}

// SetTransactionContext attaches the tenant GUCs to an open transaction.
// All repositories use this shared helper so the context keys have exactly one
// definition.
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

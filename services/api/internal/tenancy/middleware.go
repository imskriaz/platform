package tenancy

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const LocalKey = "tenant"

type SiteSurface string

const (
	SiteSurfaceMember  SiteSurface = "member"
	SiteSurfaceWebsite SiteSurface = "website"
)

var (
	ErrDatabaseUnavailable = errors.New("tenant registry is unavailable")
	ErrUnknownDomain       = errors.New("no active site is mapped to this hostname")
)

// TenantContext is resolved by the server from the verified site hostname.
// AccountID is populated by authentication middleware; callers cannot select it.
type TenantContext struct {
	NetworkID  string      `json:"network_id"`
	TenantName string      `json:"tenant_name"`
	SiteID     string      `json:"site_id"`
	SiteName   string      `json:"site_name"`
	AccountID  string      `json:"account_id,omitempty"`
	Domain     string      `json:"domain"`
	Scope      string      `json:"scope"`
	Surface    SiteSurface `json:"surface"`
}

// GetNetworkID intentionally has no root fallback. Missing tenant state must fail
// closed instead of silently granting access to another Network.
func (t TenantContext) GetNetworkID() string { return t.NetworkID }

func (t TenantContext) Valid() bool {
	return t.NetworkID != "" && t.SiteID != "" && t.Domain != ""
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

		tenant, err := ResolveByDomain(c.Context(), pool, host)
		if err != nil {
			status := http.StatusMisdirectedRequest
			code := "unknown_site_domain"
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

func ResolveByDomain(ctx context.Context, pool *pgxpool.Pool, rawHost string) (TenantContext, error) {
	if pool == nil {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	host := NormalizeHost(rawHost)
	if host == "" || strings.ContainsAny(host, "/\\") {
		return TenantContext{}, ErrUnknownDomain
	}

	row, err := dbgen.New(pool).ResolveActiveSiteByHostname(ctx, host)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return TenantContext{}, ErrUnknownDomain
		}
		return TenantContext{}, fmt.Errorf("%w: %v", ErrDatabaseUnavailable, err)
	}
	tenant := TenantContext{
		NetworkID:  row.NetworkID,
		SiteID:     row.SiteID,
		TenantName: row.NetworkName,
		SiteName:   row.SiteName,
		Surface:    SiteSurface(row.SiteSurface),
	}
	tenant.Domain = host
	tenant.Scope = "site"
	return tenant, nil
}

// ExecInTenantTx is the only supported entry point for tenant-owned queries.
// set_config uses parameters rather than interpolated SQL and the values remain
// local to this transaction.
func ExecInTenantTx(ctx context.Context, pool *pgxpool.Pool, tenant TenantContext, fn func(pgx.Tx) error) error {
	return execInTx(ctx, pool, tenant, tenant.Scope == "platform", fn)
}

// ExecInPlatformTx runs a trusted Platform operation with tenant context
// attached. It must only be reached after Go-level authentication and
// capability checks: globally owned rows (accounts, Network entities) cannot
// be written from a Network-scoped transaction by design.
func ExecInPlatformTx(ctx context.Context, pool *pgxpool.Pool, tenant TenantContext, fn func(pgx.Tx) error) error {
	return execInTx(ctx, pool, tenant, true, fn)
}

func execInTx(ctx context.Context, pool *pgxpool.Pool, tenant TenantContext, platformAdmin bool, fn func(pgx.Tx) error) error {
	if pool == nil {
		return ErrDatabaseUnavailable
	}
	if !tenant.Valid() {
		return errors.New("valid tenant context is required")
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tenant transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := SetTransactionContext(ctx, tx, tenant, platformAdmin); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit tenant transaction: %w", err)
	}
	return nil
}

// ExecInNetworkTx runs fn in a transaction scoped only to a Network. Background
// workers use it: they hold a Network id from the dispatch-scope view, not a
// resolved Site hostname.
func ExecInNetworkTx(ctx context.Context, pool *pgxpool.Pool, networkID int64, fn func(pgx.Tx) error) error {
	if pool == nil {
		return ErrDatabaseUnavailable
	}
	if networkID < 1 {
		return errors.New("a valid Network id is required")
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin Network transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT set_config('app.network_id', $1, true)`, fmt.Sprint(networkID)); err != nil {
		return fmt.Errorf("set Network transaction context: %w", err)
	}
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit Network transaction: %w", err)
	}
	return nil
}

// SetTransactionContext attaches the tenant GUCs to an open transaction.
// Trusted pre-authentication paths that manage their own transaction (authn)
// use this shared helper so the context keys have exactly one definition.
func SetTransactionContext(ctx context.Context, tx pgx.Tx, tenant TenantContext, platformAdmin bool) error {
	settings := []struct{ key, value string }{
		{"app.network_id", tenant.NetworkID},
		{"app.site_id", tenant.SiteID},
		{"app.account_id", tenant.AccountID},
		{"app.is_platform_admin", fmt.Sprintf("%t", platformAdmin)},
	}
	for _, setting := range settings {
		if _, err := tx.Exec(ctx, `SELECT set_config($1, $2, true)`, setting.key, setting.value); err != nil {
			return fmt.Errorf("set tenant transaction context %s: %w", setting.key, err)
		}
	}
	return nil
}

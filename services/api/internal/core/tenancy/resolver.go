package tenancy

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sync/singleflight"
)

const cacheWarningInterval = 30 * time.Second

type ResolutionCache interface {
	Get(context.Context, string) (RouteIndex, bool, error)
	Set(context.Context, string, RouteIndex) error
	Clear(context.Context) error
}

// RouteIndex is the bounded cache unit for one canonical Site origin. Its
// routes are ordered longest-prefix-first so one cache key serves every path
// without allowing request paths to create attacker-controlled key counts.
type RouteIndex struct {
	Routes []TenantContext `json:"routes"`
}

// Resolver is the single tenant lookup path for middleware, CORS, and browser
// session handoff. PostgreSQL remains authoritative; cache failures always
// degrade to a bounded database lookup.
type Resolver struct {
	pool             *pgxpool.Pool
	cache            ResolutionCache
	group            singleflight.Group
	warningMu        sync.Mutex
	lastCacheWarning time.Time
}

func NewResolver(pool *pgxpool.Pool, resolutionCache ResolutionCache) *Resolver {
	return &Resolver{pool: pool, cache: resolutionCache}
}

func (r *Resolver) ResolveByURL(ctx context.Context, rawOrigin, rawPath string) (TenantContext, error) {
	if r == nil || r.pool == nil {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	origin, requestPath, err := normalizeResolutionInput(rawOrigin, rawPath)
	if err != nil {
		return TenantContext{}, err
	}
	if cached, found := r.cached(ctx, origin); found {
		if resolved, resolveErr := cached.resolve(requestPath); resolveErr == nil {
			return resolved, nil
		}
		return r.resolveExactDatabase(ctx, origin, requestPath)
	}
	value, err, _ := r.group.Do(origin, func() (any, error) {
		if cached, found := r.cached(ctx, origin); found {
			return cached, nil
		}
		resolved, resolveErr := r.resolveDatabase(ctx, origin)
		if resolveErr != nil {
			return TenantContext{}, resolveErr
		}
		if r.cache != nil {
			if cacheErr := r.cache.Set(ctx, origin, resolved); cacheErr != nil {
				r.warnCacheFailure("set", cacheErr)
			}
		}
		return resolved, nil
	})
	if err != nil {
		return TenantContext{}, err
	}
	resolved, ok := value.(RouteIndex)
	if !ok {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	if tenant, resolveErr := resolved.resolve(requestPath); resolveErr == nil {
		return tenant, nil
	}
	return r.resolveExactDatabase(ctx, origin, requestPath)
}

// Invalidate removes every derived tenant mapping after a Site address, name,
// or lifecycle mutation. Cache invalidation errors do not roll back committed
// PostgreSQL writes; the short local TTL bounds stale reads during an outage.
func (r *Resolver) Invalidate(ctx context.Context) error {
	if r == nil || r.cache == nil {
		return nil
	}
	if err := r.cache.Clear(ctx); err != nil {
		r.warnCacheFailure("invalidate", err)
		return err
	}
	return nil
}

func (r *Resolver) cached(ctx context.Context, key string) (RouteIndex, bool) {
	if r == nil || r.cache == nil {
		return RouteIndex{}, false
	}
	value, found, err := r.cache.Get(ctx, key)
	if err != nil {
		r.warnCacheFailure("get", err)
		return RouteIndex{}, false
	}
	if !found || !value.Valid() {
		return RouteIndex{}, false
	}
	return value, true
}

func (r *Resolver) resolveDatabase(ctx context.Context, origin string) (RouteIndex, error) {
	if r == nil || r.pool == nil {
		return RouteIndex{}, ErrDatabaseUnavailable
	}
	queryContext, cancel := context.WithTimeout(ctx, resolutionTimeout)
	defer cancel()
	rows, err := dbgen.New(r.pool).ListActiveSiteRoutesByOrigin(queryContext, origin)
	if err != nil {
		return RouteIndex{}, fmt.Errorf("%w: %v", ErrDatabaseUnavailable, err)
	}
	if len(rows) == 0 {
		return RouteIndex{}, ErrUnknownSiteURL
	}
	index := RouteIndex{Routes: make([]TenantContext, 0, len(rows))}
	for _, row := range rows {
		tenant, tenantErr := tenantFromResolution(siteResolution{
			URL: row.Url, Origin: row.Origin, PathPrefix: row.PathPrefix,
			NetworkID: row.NetworkID, SiteID: row.SiteID,
			NetworkName: row.NetworkName, SiteName: row.SiteName,
			SiteSurface: row.SiteSurface, IconURL: row.IconUrl,
		}, origin)
		if tenantErr != nil {
			return RouteIndex{}, tenantErr
		}
		index.Routes = append(index.Routes, tenant)
	}
	return index, nil
}

func (r *Resolver) resolveExactDatabase(ctx context.Context, origin, requestPath string) (TenantContext, error) {
	queryContext, cancel := context.WithTimeout(ctx, resolutionTimeout)
	defer cancel()
	row, err := dbgen.New(r.pool).ResolveActiveSiteByURL(queryContext, dbgen.ResolveActiveSiteByURLParams{
		RequestOrigin: origin,
		RequestPath:   requestPath,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return TenantContext{}, ErrUnknownSiteURL
		}
		return TenantContext{}, fmt.Errorf("%w: %v", ErrDatabaseUnavailable, err)
	}
	return tenantFromResolution(siteResolution{
		URL: row.Url, Origin: row.Origin, PathPrefix: row.PathPrefix,
		NetworkID: row.NetworkID, SiteID: row.SiteID,
		NetworkName: row.NetworkName, SiteName: row.SiteName,
		SiteSurface: row.SiteSurface, IconURL: row.IconUrl,
	}, origin)
}

type siteResolution struct {
	URL, Origin, PathPrefix, NetworkID, SiteID, NetworkName, SiteName, SiteSurface, IconURL string
}

func tenantFromResolution(row siteResolution, origin string) (TenantContext, error) {
	stored, err := ParseAbsoluteSiteURL(row.URL)
	if err != nil || stored.URL != row.URL || stored.Origin != row.Origin ||
		stored.PathPrefix != row.PathPrefix || stored.Origin != origin {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	var iconURL *string
	if row.IconURL != "" {
		iconURL = &row.IconURL
	}
	return TenantContext{
		NetworkID: row.NetworkID, NetworkName: row.NetworkName,
		SiteID: row.SiteID, SiteName: row.SiteName,
		SiteIconURL: iconURL,
		URL:         row.URL, Origin: row.Origin, PathPrefix: row.PathPrefix,
		Scope: "site", Surface: SiteSurface(row.SiteSurface),
	}, nil
}

func (i RouteIndex) Valid() bool {
	if len(i.Routes) == 0 {
		return false
	}
	for _, route := range i.Routes {
		if !route.Valid() {
			return false
		}
	}
	return true
}

func (i RouteIndex) resolve(requestPath string) (TenantContext, error) {
	for _, route := range i.Routes {
		if route.PathPrefix == "/" || requestPath == route.PathPrefix ||
			strings.HasPrefix(requestPath, route.PathPrefix+"/") {
			return route, nil
		}
	}
	return TenantContext{}, ErrUnknownSiteURL
}

func (r *Resolver) warnCacheFailure(operation string, err error) {
	if r == nil {
		return
	}
	r.warningMu.Lock()
	defer r.warningMu.Unlock()
	now := time.Now()
	if now.Sub(r.lastCacheWarning) < cacheWarningInterval {
		return
	}
	r.lastCacheWarning = now
	log.Printf("tenant cache %s failed; using PostgreSQL: %v", operation, err)
}

func normalizeResolutionInput(rawOrigin, rawPath string) (string, string, error) {
	origin, err := ParseAbsoluteSiteURL(rawOrigin)
	if err != nil || origin.PathPrefix != "/" || origin.URL != origin.Origin {
		return "", "", ErrUnknownSiteURL
	}
	requestPath, err := NormalizeRequestPath(rawPath)
	if err != nil {
		return "", "", err
	}
	return origin.Origin, requestPath, nil
}

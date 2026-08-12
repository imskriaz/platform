package tenancy

import (
	"context"
	"errors"
	"fmt"
	"log"
	"sync"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sync/singleflight"
)

const cacheWarningInterval = 30 * time.Second

type ResolutionCache interface {
	Get(context.Context, string) (TenantContext, bool, error)
	Set(context.Context, string, TenantContext) error
	Clear(context.Context) error
}

// Resolver is the single tenant lookup path for middleware, CORS, and browser
// session handoff. PostgreSQL remains authoritative; cache failures always
// degrade to a bounded database lookup.
type Resolver struct {
	pool             *pgxpool.Pool
	cache            ResolutionCache
	group            singleflight.Group
	resolutionMu     sync.RWMutex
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
	r.resolutionMu.RLock()
	defer r.resolutionMu.RUnlock()
	origin, requestPath, key, err := normalizeResolutionInput(rawOrigin, rawPath)
	if err != nil {
		return TenantContext{}, err
	}
	if cached, found := r.cached(ctx, key); found {
		return cached, nil
	}
	value, err, _ := r.group.Do(key, func() (any, error) {
		if cached, found := r.cached(ctx, key); found {
			return cached, nil
		}
		resolved, resolveErr := r.resolveDatabase(ctx, origin, requestPath)
		if resolveErr != nil {
			return TenantContext{}, resolveErr
		}
		if r.cache != nil {
			if cacheErr := r.cache.Set(ctx, key, resolved); cacheErr != nil {
				r.warnCacheFailure("set", cacheErr)
			}
		}
		return resolved, nil
	})
	if err != nil {
		return TenantContext{}, err
	}
	resolved, ok := value.(TenantContext)
	if !ok {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	return resolved, nil
}

// Invalidate removes every derived tenant mapping after a Site address, name,
// or lifecycle mutation. Cache invalidation errors do not roll back committed
// PostgreSQL writes; the short local TTL bounds stale reads during an outage.
func (r *Resolver) Invalidate(ctx context.Context) error {
	if r == nil || r.cache == nil {
		return nil
	}
	r.resolutionMu.Lock()
	defer r.resolutionMu.Unlock()
	if err := r.cache.Clear(ctx); err != nil {
		r.warnCacheFailure("invalidate", err)
		return err
	}
	return nil
}

func (r *Resolver) cached(ctx context.Context, key string) (TenantContext, bool) {
	if r == nil || r.cache == nil {
		return TenantContext{}, false
	}
	value, found, err := r.cache.Get(ctx, key)
	if err != nil {
		r.warnCacheFailure("get", err)
		return TenantContext{}, false
	}
	if !found || !value.Valid() {
		return TenantContext{}, false
	}
	return value, true
}

func (r *Resolver) resolveDatabase(ctx context.Context, origin, requestPath string) (TenantContext, error) {
	if r == nil || r.pool == nil {
		return TenantContext{}, ErrDatabaseUnavailable
	}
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
	stored, err := ParseAbsoluteSiteURL(row.Url)
	if err != nil || stored.URL != row.Url || stored.Origin != row.Origin ||
		stored.PathPrefix != row.PathPrefix || stored.Origin != origin {
		return TenantContext{}, ErrDatabaseUnavailable
	}
	return TenantContext{
		NetworkID: row.NetworkID, NetworkName: row.NetworkName,
		SiteID: row.SiteID, SiteName: row.SiteName,
		URL: row.Url, Origin: row.Origin, PathPrefix: row.PathPrefix,
		Scope: "site", Surface: SiteSurface(row.SiteSurface),
	}, nil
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

func normalizeResolutionInput(rawOrigin, rawPath string) (string, string, string, error) {
	origin, err := ParseAbsoluteSiteURL(rawOrigin)
	if err != nil || origin.PathPrefix != "/" || origin.URL != origin.Origin {
		return "", "", "", ErrUnknownSiteURL
	}
	requestPath, err := NormalizeRequestPath(rawPath)
	if err != nil {
		return "", "", "", err
	}
	return origin.Origin, requestPath, origin.Origin + "\n" + requestPath, nil
}

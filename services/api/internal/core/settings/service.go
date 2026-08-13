package settings

import (
	"context"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

const operationTimeout = 3 * time.Second

type store interface {
	GetNetworkSettings(context.Context, tenancy.TenantContext) (NetworkSettings, error)
	PutNetworkSettings(context.Context, tenancy.TenantContext, UpdateNetworkSettings) (NetworkSettings, error)
	GetSiteSettings(context.Context, tenancy.TenantContext) (SiteSettings, error)
	PutSiteSettings(context.Context, tenancy.TenantContext, UpdateSiteSettings) (SiteSettings, error)
}

func (s *Service) GetNetwork(ctx context.Context, tenant tenancy.TenantContext) (NetworkSettings, error) {
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	if !tenant.Valid() {
		return NetworkSettings{}, ErrInvalidInput
	}
	return s.store.GetNetworkSettings(ctx, tenant)
}

func (s *Service) UpdateNetwork(ctx context.Context, tenant tenancy.TenantContext, input UpdateNetworkSettings) (NetworkSettings, error) {
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	normalized, err := NormalizeNetworkSettings(input)
	if err != nil || !tenant.Valid() {
		return NetworkSettings{}, ErrInvalidInput
	}
	return s.store.PutNetworkSettings(ctx, tenant, normalized)
}

type Service struct {
	store       store
	platformURL string
}

func NewService(store store, platformURL string) *Service {
	return &Service{store: store, platformURL: platformURL}
}

func (s *Service) PlatformURL(ctx context.Context) (*string, error) {
	return &s.platformURL, nil
}

func (s *Service) GetSite(ctx context.Context, tenant tenancy.TenantContext) (SiteSettings, error) {
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	if !tenant.Valid() {
		return SiteSettings{}, ErrInvalidInput
	}
	return s.store.GetSiteSettings(ctx, tenant)
}

func (s *Service) UpdateSite(ctx context.Context, tenant tenancy.TenantContext, input UpdateSiteSettings) (SiteSettings, error) {
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	normalized, err := NormalizeSiteSettings(input)
	if err != nil {
		return SiteSettings{}, err
	}
	if !tenant.Valid() {
		return SiteSettings{}, ErrInvalidInput
	}
	return s.store.PutSiteSettings(ctx, tenant, normalized)
}

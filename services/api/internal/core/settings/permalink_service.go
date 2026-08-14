package settings

import (
	"context"
	"fmt"

	"github.com/alumnicommons/platform/services/api/internal/core/post"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

func (s *Service) PostPermalinkSettings(ctx context.Context, tenant tenancy.TenantContext) (post.PermalinkSettings, error) {
	value, err := s.GetSitePermalinks(ctx, tenant)
	if err != nil {
		return post.PermalinkSettings{}, err
	}
	return post.PermalinkSettings{Structure: value.Structure}, nil
}

type permalinkStore interface {
	GetSitePermalinkSettings(context.Context, tenancy.TenantContext) (SitePermalinkSettings, error)
	PutSitePermalinkSettings(context.Context, tenancy.TenantContext, UpdateSitePermalinkSettings) (SitePermalinkSettings, error)
}

func (s *Service) GetSitePermalinks(ctx context.Context, tenant tenancy.TenantContext) (SitePermalinkSettings, error) {
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	if !tenant.Valid() {
		return SitePermalinkSettings{}, ErrInvalidInput
	}
	store, ok := s.store.(permalinkStore)
	if !ok {
		return SitePermalinkSettings{}, fmt.Errorf("permalink settings store is not configured")
	}
	return store.GetSitePermalinkSettings(ctx, tenant)
}

func (s *Service) UpdateSitePermalinks(ctx context.Context, tenant tenancy.TenantContext, input UpdateSitePermalinkSettings) (SitePermalinkSettings, error) {
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	normalized, err := NormalizeSitePermalinkSettings(input)
	if err != nil || !tenant.Valid() {
		return SitePermalinkSettings{}, ErrInvalidInput
	}
	store, ok := s.store.(permalinkStore)
	if !ok {
		return SitePermalinkSettings{}, fmt.Errorf("permalink settings store is not configured")
	}
	return store.PutSitePermalinkSettings(ctx, tenant, normalized)
}

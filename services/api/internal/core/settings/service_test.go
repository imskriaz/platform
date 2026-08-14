package settings

import (
	"context"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

type memoryStore struct {
	getErr error
	putErr error
}

func (s *memoryStore) GetNetworkSettings(context.Context, tenancy.TenantContext) (NetworkSettings, error) {
	return NetworkSettings{NetworkName: "Example", Locale: "en", Timezone: "UTC"}, s.getErr
}

func (s *memoryStore) PutNetworkSettings(_ context.Context, _ tenancy.TenantContext, input UpdateNetworkSettings) (NetworkSettings, error) {
	if s.putErr != nil {
		return NetworkSettings{}, s.putErr
	}
	return NetworkSettings{NetworkName: input.NetworkName, Locale: input.Locale, Timezone: input.Timezone}, nil
}

func (s *memoryStore) GetSiteSettings(context.Context, tenancy.TenantContext) (SiteSettings, error) {
	return SiteSettings{}, s.getErr
}

func (s *memoryStore) PutSiteSettings(_ context.Context, _ tenancy.TenantContext, input UpdateSiteSettings) (SiteSettings, error) {
	if s.putErr != nil {
		return SiteSettings{}, s.putErr
	}
	return SiteSettings{
		SiteTitle: input.SiteTitle, Tagline: input.Tagline,
		AdministrationEmail: input.AdministrationEmail, PrimaryLocale: input.PrimaryLocale,
		Timezone: input.Timezone, DateFormat: input.DateFormat,
		IconAssetID: input.IconAssetID,
	}, nil
}

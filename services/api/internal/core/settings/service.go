package settings

import (
	"context"
	"fmt"
)

type store interface {
	GetPlatformURL(context.Context) (*string, error)
	PutPlatformURL(context.Context, string) error
}

type Service struct {
	store store
}

func NewService(store store) *Service {
	return &Service{store: store}
}

func (s *Service) Get(ctx context.Context) (PlatformSettings, error) {
	storedURL, err := s.store.GetPlatformURL(ctx)
	if err != nil {
		return PlatformSettings{}, err
	}
	if storedURL == nil {
		return PlatformSettings{}, nil
	}

	platformURL, err := NormalizePlatformURL(*storedURL)
	if err != nil {
		return PlatformSettings{}, fmt.Errorf("invalid stored platform_url: %w", err)
	}
	return PlatformSettings{PlatformURL: &platformURL}, nil
}

// PlatformURL returns the canonical Platform URL for core services that need
// the same runtime authority as the administration API.
func (s *Service) PlatformURL(ctx context.Context) (string, error) {
	value, err := s.Get(ctx)
	if err != nil {
		return "", err
	}
	if value.PlatformURL == nil {
		return "", fmt.Errorf("platform_url is not configured")
	}
	return *value.PlatformURL, nil
}

func (s *Service) Update(ctx context.Context, input UpdatePlatformSettings) (PlatformSettings, error) {
	platformURL, err := NormalizePlatformURL(input.PlatformURL)
	if err != nil {
		return PlatformSettings{}, err
	}
	if err := s.store.PutPlatformURL(ctx, platformURL); err != nil {
		return PlatformSettings{}, err
	}
	return PlatformSettings{PlatformURL: &platformURL}, nil
}

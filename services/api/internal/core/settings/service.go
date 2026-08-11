package settings

import (
	"context"
	"fmt"
	"time"
)

const operationTimeout = 3 * time.Second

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
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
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
	if platformURL != *storedURL {
		return PlatformSettings{}, fmt.Errorf("invalid stored platform_url: value is not canonical")
	}
	return PlatformSettings{PlatformURL: &platformURL}, nil
}

func (s *Service) Update(ctx context.Context, input UpdatePlatformSettings) (PlatformSettings, error) {
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	platformURL, err := NormalizePlatformURL(input.PlatformURL)
	if err != nil {
		return PlatformSettings{}, err
	}
	if err := s.store.PutPlatformURL(ctx, platformURL); err != nil {
		return PlatformSettings{}, err
	}
	return PlatformSettings{PlatformURL: &platformURL}, nil
}

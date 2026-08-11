package settings

import (
	"context"
	"errors"
	"testing"
)

type memoryStore struct {
	platformURL *string
	getErr      error
	putErr      error
}

func (s *memoryStore) GetPlatformURL(context.Context) (*string, error) {
	return s.platformURL, s.getErr
}

func (s *memoryStore) PutPlatformURL(_ context.Context, value string) error {
	if s.putErr != nil {
		return s.putErr
	}
	s.platformURL = &value
	return nil
}

func TestServiceUpdateNormalizesAndPersistsPlatformURL(t *testing.T) {
	t.Parallel()
	store := &memoryStore{}
	service := NewService(store)

	value, err := service.Update(context.Background(), UpdatePlatformSettings{
		PlatformURL: "https://new.AlumniCommons.com/",
	})
	if err != nil {
		t.Fatal(err)
	}
	if value.PlatformURL == nil || *value.PlatformURL != "https://new.alumnicommons.com" {
		t.Fatalf("unexpected response: %#v", value)
	}
	if store.platformURL == nil || *store.platformURL != "https://new.alumnicommons.com" {
		t.Fatalf("unexpected stored value: %#v", store.platformURL)
	}
}

func TestServiceGetRejectsInvalidStoredPlatformURL(t *testing.T) {
	t.Parallel()
	stored := "http://new.alumnicommons.com"
	service := NewService(&memoryStore{platformURL: &stored})
	if _, err := service.Get(context.Background()); err == nil {
		t.Fatal("expected invalid stored URL to fail closed")
	}
}

func TestServiceDoesNotHideStoreFailure(t *testing.T) {
	t.Parallel()
	want := errors.New("database unavailable")
	service := NewService(&memoryStore{getErr: want})
	if _, err := service.Get(context.Background()); !errors.Is(err, want) {
		t.Fatalf("Get error = %v, want %v", err, want)
	}
}

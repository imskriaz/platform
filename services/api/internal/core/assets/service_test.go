package assets

import (
	"bytes"
	"context"
	"errors"
	"io"
	"testing"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

type memoryObjectStore struct {
	put       StoredObject
	content   []byte
	removed   []string
	putError  error
	openError error
	removeErr error
}

func (store *memoryObjectStore) Put(_ context.Context, _, _ string, content io.Reader) (StoredObject, error) {
	if store.putError != nil {
		return StoredObject{}, store.putError
	}
	data, err := io.ReadAll(content)
	if err != nil {
		return StoredObject{}, err
	}
	store.content = data
	return store.put, nil
}
func (store *memoryObjectStore) Open(_ context.Context, _ string) (ObjectContent, error) {
	return ObjectContent{Data: append([]byte(nil), store.content...)}, store.openError
}
func (store *memoryObjectStore) Exists(_ context.Context, _ string) (bool, error) { return true, nil }
func (store *memoryObjectStore) Remove(_ context.Context, key string) error {
	store.removed = append(store.removed, key)
	return store.removeErr
}

type memoryRepository struct {
	created Asset
	err     error
	deleted int
}

func (*memoryRepository) List(context.Context, Actor, tenancy.TenantContext, ListInput) (Page, error) {
	return Page{}, nil
}
func (repository *memoryRepository) Create(context.Context, Actor, tenancy.TenantContext, UploadInput, string, StoredObject) (Asset, error) {
	return repository.created, repository.err
}
func (repository *memoryRepository) Active(context.Context, tenancy.TenantContext, string) (Asset, error) {
	return repository.created, repository.err
}
func (repository *memoryRepository) Get(context.Context, Actor, tenancy.TenantContext, string) (Asset, error) {
	return repository.created, repository.err
}
func (repository *memoryRepository) UpdateMetadata(context.Context, Actor, tenancy.TenantContext, string, MetadataInput) (Asset, error) {
	return repository.created, repository.err
}
func (*memoryRepository) ChangeState(context.Context, Actor, tenancy.TenantContext, StateInput, func([]Asset) error) (StateResult, error) {
	return StateResult{}, nil
}
func (repository *memoryRepository) Delete(context.Context, Actor, tenancy.TenantContext, string, string) (Asset, error) {
	if repository.err == nil {
		repository.deleted++
	}
	return repository.created, repository.err
}

func TestUploadRemovesObjectWhenMetadataWriteFails(t *testing.T) {
	objectStore := &memoryObjectStore{put: StoredObject{Key: "1/2/object", Size: 12, Checksum: "hash"}}
	repository := &memoryRepository{err: errors.New("database unavailable")}
	service := NewService(repository, objectStore)
	_, err := service.Upload(context.Background(), Actor{UserID: "10"}, testTenant(), UploadInput{
		FileName: "notes.txt", DeclaredType: "text/plain", SizeHint: 12, Content: bytes.NewBufferString("plain text ok"),
	})
	if err == nil {
		t.Fatal("metadata failure was accepted")
	}
	if len(objectStore.removed) != 1 || objectStore.removed[0] != "1/2/object" {
		t.Fatalf("removed objects = %#v", objectStore.removed)
	}
}

func TestContentRejectsChecksumMismatch(t *testing.T) {
	repository := &memoryRepository{created: Asset{
		ID: "1", ObjectKey: "1/2/object", SizeBytes: 5, ChecksumSHA256: "incorrect",
		UpdatedAt: time.Now(),
	}}
	service := NewService(repository, &memoryObjectStore{content: []byte("hello")})
	if _, _, err := service.Content(context.Background(), testTenant(), "1"); err == nil {
		t.Fatal("checksum mismatch was accepted")
	}
}

func TestChangeStateIsBoundedAndRejectsDuplicateItems(t *testing.T) {
	service := NewService(&memoryRepository{}, &memoryObjectStore{})
	items := make([]StateItem, maxBulkAssets+1)
	for index := range items {
		items[index] = StateItem{ID: "1", Revision: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}
	}
	if _, err := service.ChangeState(context.Background(), Actor{}, testTenant(), StateInput{Status: StatusDeleted, Items: items}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("oversized bulk error = %v", err)
	}
	items = items[:2]
	if _, err := service.ChangeState(context.Background(), Actor{}, testTenant(), StateInput{Status: StatusDeleted, Items: items}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("duplicate bulk error = %v", err)
	}
}

func TestDeleteKeepsObjectWhenMetadataDeleteFails(t *testing.T) {
	item := deletedTestAsset()
	repository := &memoryRepository{created: item, err: errors.New("database unavailable")}
	objects := &memoryObjectStore{}
	service := NewService(repository, objects)
	if err := service.Delete(context.Background(), Actor{}, testTenant(), item.ID, item.Revision); err == nil {
		t.Fatal("metadata delete failure was accepted")
	}
	if len(objects.removed) != 0 {
		t.Fatalf("objects removed before metadata commit = %#v", objects.removed)
	}
}

func TestDeleteCommitsMetadataWhenObjectCleanupFails(t *testing.T) {
	item := deletedTestAsset()
	repository := &memoryRepository{created: item}
	objects := &memoryObjectStore{removeErr: errors.New("storage unavailable")}
	service := NewService(repository, objects)
	if err := service.Delete(context.Background(), Actor{}, testTenant(), item.ID, item.Revision); err != nil {
		t.Fatalf("delete reported false failure after metadata commit: %v", err)
	}
	if repository.deleted != 1 || len(objects.removed) != 1 {
		t.Fatalf("deleted metadata = %d, cleanup attempts = %#v", repository.deleted, objects.removed)
	}
}

func deletedTestAsset() Asset {
	return Asset{
		ID: "1", ObjectKey: "1/2/object", Status: StatusDeleted,
		Revision: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
	}
}

func testTenant() tenancy.TenantContext {
	return tenancy.TenantContext{NetworkID: "1", SiteID: "2", URL: "https://example.test", Origin: "https://example.test", PathPrefix: "/"}
}

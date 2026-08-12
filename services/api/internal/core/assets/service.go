package assets

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

const maxBulkAssets = 100

type Store interface {
	List(context.Context, Actor, tenancy.TenantContext, ListInput) (Page, error)
	Create(context.Context, Actor, tenancy.TenantContext, UploadInput, string, StoredObject) (Asset, error)
	Active(context.Context, tenancy.TenantContext, string) (Asset, error)
	Get(context.Context, Actor, tenancy.TenantContext, string) (Asset, error)
	UpdateMetadata(context.Context, Actor, tenancy.TenantContext, string, MetadataInput) (Asset, error)
	ChangeState(context.Context, Actor, tenancy.TenantContext, StateInput, func([]Asset) error) (StateResult, error)
	Delete(context.Context, Actor, tenancy.TenantContext, string, string) (Asset, error)
}

type Service struct {
	repository Store
	objects    ObjectStore
}

func NewService(repository Store, objects ObjectStore) *Service {
	return &Service{repository: repository, objects: objects}
}

func (service *Service) List(ctx context.Context, actor Actor, tenant tenancy.TenantContext, input ListInput) (Page, error) {
	input, err := normalizeListInput(input)
	if err != nil {
		return Page{}, err
	}
	return service.repository.List(ctx, actor, tenant, input)
}

func (service *Service) Upload(ctx context.Context, actor Actor, tenant tenancy.TenantContext, input UploadInput) (Asset, error) {
	if !tenant.Valid() || actor.UserID == "" {
		return Asset{}, ErrInvalidInput
	}
	input, mimeType, _, err := inspectUpload(input)
	if err != nil {
		return Asset{}, err
	}
	stored, err := service.objects.Put(ctx, tenant.NetworkID, tenant.SiteID, input.Content)
	if err != nil {
		return Asset{}, err
	}
	item, err := service.repository.Create(ctx, actor, tenant, input, mimeType, stored)
	if err != nil {
		removeErr := service.objects.Remove(ctx, stored.Key)
		if removeErr != nil {
			return Asset{}, fmt.Errorf("create asset metadata: %w; remove unreferenced object: %v", err, removeErr)
		}
		return Asset{}, err
	}
	return item, nil
}

func (service *Service) UpdateMetadata(ctx context.Context, actor Actor, tenant tenancy.TenantContext, id string, input MetadataInput) (Asset, error) {
	if !validID(id) || !validRevision(input.Revision) {
		return Asset{}, ErrInvalidInput
	}
	current, err := service.repository.Get(ctx, actor, tenant, id)
	if err != nil {
		return Asset{}, err
	}
	fileName, err := validateRename(input.FileName, current.MIMEType)
	if err != nil {
		return Asset{}, err
	}
	altText, err := normalizeAltText(input.AltText, current.Kind)
	if err != nil {
		return Asset{}, err
	}
	input.FileName, input.AltText = fileName, altText
	return service.repository.UpdateMetadata(ctx, actor, tenant, id, input)
}

func (service *Service) ChangeState(ctx context.Context, actor Actor, tenant tenancy.TenantContext, input StateInput) (StateResult, error) {
	if input.Status != StatusActive && input.Status != StatusDeleted || len(input.Items) == 0 || len(input.Items) > maxBulkAssets {
		return StateResult{}, ErrInvalidInput
	}
	seen := make(map[string]bool, len(input.Items))
	for _, item := range input.Items {
		if !validID(item.ID) || !validRevision(item.Revision) || seen[item.ID] {
			return StateResult{}, ErrInvalidInput
		}
		seen[item.ID] = true
	}
	validate := func(items []Asset) error {
		if input.Status != StatusActive {
			return nil
		}
		for _, item := range items {
			exists, err := service.objects.Exists(ctx, item.ObjectKey)
			if err != nil {
				return err
			}
			if !exists {
				return ErrInvalidState
			}
		}
		return nil
	}
	return service.repository.ChangeState(ctx, actor, tenant, input, validate)
}

func (service *Service) Delete(ctx context.Context, actor Actor, tenant tenancy.TenantContext, id, revision string) error {
	if !validID(id) || !validRevision(revision) {
		return ErrInvalidInput
	}
	current, err := service.repository.Get(ctx, actor, tenant, id)
	if err != nil {
		return err
	}
	if current.Revision != revision {
		return ErrRevisionConflict
	}
	if current.Status != StatusDeleted {
		return ErrInvalidState
	}
	if _, err := service.repository.Delete(ctx, actor, tenant, id, revision); err != nil {
		return err
	}
	if err := service.objects.Remove(ctx, current.ObjectKey); err != nil {
		log.Printf("asset purge cleanup failed for %s: %v", current.ObjectKey, err)
	}
	return nil
}

func (service *Service) Content(ctx context.Context, tenant tenancy.TenantContext, id string) (Asset, []byte, error) {
	if !validID(id) {
		return Asset{}, nil, ErrNotFound
	}
	item, err := service.repository.Active(ctx, tenant, id)
	if err != nil {
		return Asset{}, nil, err
	}
	object, err := service.objects.Open(ctx, item.ObjectKey)
	if err != nil {
		return Asset{}, nil, err
	}
	if int64(len(object.Data)) != item.SizeBytes {
		return Asset{}, nil, errors.New("asset object size does not match metadata")
	}
	digest := sha256.Sum256(object.Data)
	if hex.EncodeToString(digest[:]) != item.ChecksumSHA256 {
		return Asset{}, nil, errors.New("asset object checksum does not match metadata")
	}
	return item, object.Data, nil
}

func assetRevision(item Asset) string {
	parts := []string{
		item.ID, item.FileName, item.MIMEType, strconv.FormatInt(item.SizeBytes, 10),
		item.ChecksumSHA256, item.AltText, string(item.Status),
		item.UpdatedAt.UTC().Format(time.RFC3339Nano),
	}
	digest := sha256.Sum256([]byte(strings.Join(parts, "\x00")))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func validID(value string) bool {
	id, err := strconv.ParseInt(value, 10, 64)
	return err == nil && id > 0
}

func validRevision(value string) bool {
	if len(value) != 43 {
		return false
	}
	_, err := base64.RawURLEncoding.DecodeString(value)
	return err == nil
}

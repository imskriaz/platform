package assets

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Actor struct {
	UserID        string
	PlatformAdmin bool
	NetworkAdmin  bool
	SiteAdmin     bool
}

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

func (repository *Repository) List(ctx context.Context, actor Actor, tenant tenancy.TenantContext, input ListInput) (Page, error) {
	tx, err := repository.transaction(ctx, actor, tenant)
	if err != nil {
		return Page{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	parameters := dbgen.CountAdminAssetsParams{
		NetworkID: tenant.NetworkID, SiteID: tenant.SiteID, Status: string(input.Status),
		Kind: string(input.Kind), Search: input.Search,
	}
	total, err := queries.CountAdminAssets(ctx, parameters)
	if err != nil {
		return Page{}, err
	}
	rows, err := queries.ListAdminAssets(ctx, dbgen.ListAdminAssetsParams{
		NetworkID: parameters.NetworkID, SiteID: parameters.SiteID, Status: parameters.Status,
		Kind: parameters.Kind, Search: parameters.Search,
		ResultLimit: int32(input.Limit), ResultOffset: int32(input.Offset),
	})
	if err != nil {
		return Page{}, err
	}
	items := make([]Asset, 0, len(rows))
	for _, row := range rows {
		items = append(items, assetFromListRow(row))
	}
	if err := tx.Commit(ctx); err != nil {
		return Page{}, err
	}
	return Page{Items: items, Page: pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}

func (repository *Repository) Create(ctx context.Context, actor Actor, tenant tenancy.TenantContext, input UploadInput, mimeType string, stored StoredObject) (Asset, error) {
	tx, err := repository.transaction(ctx, actor, tenant)
	if err != nil {
		return Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	row, err := dbgen.New(tx).InsertAsset(ctx, dbgen.InsertAssetParams{
		NetworkID: tenant.NetworkID, SiteID: tenant.SiteID, UserID: actor.UserID,
		ObjectKey: stored.Key, FileName: input.FileName, MimeType: mimeType,
		SizeBytes: stored.Size, ChecksumSha256: stored.Checksum, AltText: input.AltText,
	})
	if err != nil {
		return Asset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Asset{}, err
	}
	return assetFromInsertRow(row), nil
}

func (repository *Repository) Active(ctx context.Context, tenant tenancy.TenantContext, id string) (Asset, error) {
	tx, err := repository.transaction(ctx, Actor{}, tenant)
	if err != nil {
		return Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	row, err := dbgen.New(tx).GetActiveAsset(ctx, dbgen.GetActiveAssetParams{
		AssetID: id, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Asset{}, ErrNotFound
	}
	if err != nil {
		return Asset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Asset{}, err
	}
	return assetFromActiveRow(row), nil
}

func (repository *Repository) Get(ctx context.Context, actor Actor, tenant tenancy.TenantContext, id string) (Asset, error) {
	tx, err := repository.transaction(ctx, actor, tenant)
	if err != nil {
		return Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	item, err := getAdminAsset(ctx, dbgen.New(tx), tenant, id)
	if err != nil {
		return Asset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Asset{}, err
	}
	return item, nil
}

func (repository *Repository) UpdateMetadata(ctx context.Context, actor Actor, tenant tenancy.TenantContext, id string, input MetadataInput) (Asset, error) {
	tx, err := repository.transaction(ctx, actor, tenant)
	if err != nil {
		return Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	locked, err := lockAssets(ctx, queries, tenant, []string{id})
	if err != nil {
		return Asset{}, err
	}
	if len(locked) != 1 {
		return Asset{}, ErrNotFound
	}
	if locked[0].Revision != input.Revision {
		return Asset{}, ErrRevisionConflict
	}
	if err := queries.UpdateAssetMetadata(ctx, dbgen.UpdateAssetMetadataParams{
		FileName: input.FileName, AltText: input.AltText, AssetID: id,
		NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
	}); err != nil {
		return Asset{}, err
	}
	item, err := getAdminAsset(ctx, queries, tenant, id)
	if err != nil {
		return Asset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Asset{}, err
	}
	return item, nil
}

func (repository *Repository) ChangeState(
	ctx context.Context,
	actor Actor,
	tenant tenancy.TenantContext,
	input StateInput,
	validate func([]Asset) error,
) (StateResult, error) {
	tx, err := repository.transaction(ctx, actor, tenant)
	if err != nil {
		return StateResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	ids := make([]string, 0, len(input.Items))
	revisions := make(map[string]string, len(input.Items))
	for _, item := range input.Items {
		ids = append(ids, item.ID)
		revisions[item.ID] = item.Revision
	}
	locked, err := lockAssets(ctx, queries, tenant, ids)
	if err != nil {
		return StateResult{}, err
	}
	if len(locked) != len(input.Items) {
		return StateResult{}, ErrNotFound
	}
	for _, item := range locked {
		if revisions[item.ID] != item.Revision {
			return StateResult{}, ErrRevisionConflict
		}
		if input.Status == StatusDeleted && item.Status != StatusActive || input.Status == StatusActive && item.Status != StatusDeleted {
			return StateResult{}, ErrInvalidState
		}
	}
	if validate != nil {
		if err := validate(locked); err != nil {
			return StateResult{}, err
		}
	}
	updated, err := queries.UpdateAssetsStatus(ctx, dbgen.UpdateAssetsStatusParams{
		Status: string(input.Status), AssetIds: ids,
		NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
	})
	if err != nil {
		return StateResult{}, err
	}
	if updated != int64(len(ids)) {
		return StateResult{}, ErrRevisionConflict
	}
	if err := tx.Commit(ctx); err != nil {
		return StateResult{}, err
	}
	return StateResult{Updated: len(ids)}, nil
}

func (repository *Repository) Delete(ctx context.Context, actor Actor, tenant tenancy.TenantContext, id, revision string) (Asset, error) {
	tx, err := repository.transaction(ctx, actor, tenant)
	if err != nil {
		return Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	locked, err := lockAssets(ctx, queries, tenant, []string{id})
	if err != nil {
		return Asset{}, err
	}
	if len(locked) != 1 {
		return Asset{}, ErrNotFound
	}
	item := locked[0]
	if item.Revision != revision {
		return Asset{}, ErrRevisionConflict
	}
	if item.Status != StatusDeleted {
		return Asset{}, ErrInvalidState
	}
	deleted, err := queries.DeleteAsset(ctx, dbgen.DeleteAssetParams{
		AssetID: id, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
	})
	if err != nil {
		return Asset{}, err
	}
	if deleted != 1 {
		return Asset{}, ErrRevisionConflict
	}
	if err := tx.Commit(ctx); err != nil {
		return Asset{}, err
	}
	return item, nil
}

func (repository *Repository) transaction(ctx context.Context, actor Actor, tenant tenancy.TenantContext) (pgx.Tx, error) {
	tx, err := repository.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, actor.PlatformAdmin); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('app.is_network_admin', $1, true)`, strconv.FormatBool(actor.NetworkAdmin)); err != nil {
		_ = tx.Rollback(ctx)
		return nil, fmt.Errorf("set asset authorization context: %w", err)
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('app.is_site_admin', $1, true)`, strconv.FormatBool(actor.SiteAdmin)); err != nil {
		_ = tx.Rollback(ctx)
		return nil, fmt.Errorf("set asset Site authorization context: %w", err)
	}
	return tx, nil
}

func lockAssets(ctx context.Context, queries *dbgen.Queries, tenant tenancy.TenantContext, ids []string) ([]Asset, error) {
	rows, err := queries.LockAdminAssets(ctx, dbgen.LockAdminAssetsParams{
		AssetIds: ids, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
	})
	if err != nil {
		return nil, err
	}
	items := make([]Asset, 0, len(rows))
	for _, row := range rows {
		items = append(items, assetFromLockRow(row))
	}
	return items, nil
}

func getAdminAsset(ctx context.Context, queries *dbgen.Queries, tenant tenancy.TenantContext, id string) (Asset, error) {
	row, err := queries.GetAdminAsset(ctx, dbgen.GetAdminAssetParams{
		AssetID: id, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Asset{}, ErrNotFound
	}
	if err != nil {
		return Asset{}, err
	}
	return assetFromAdminRow(row), nil
}

func baseAsset(id, networkID, siteID, userID, objectKey, fileName, mimeType string, size int64, checksum, altText, status string, createdAt, updatedAt time.Time) Asset {
	item := Asset{
		ID: id, NetworkID: networkID, SiteID: siteID, UploadedByUserID: userID,
		ObjectKey: objectKey, FileName: fileName, MIMEType: mimeType, Kind: kindFromMIME(mimeType),
		SizeBytes: size, ChecksumSHA256: checksum, AltText: altText, Status: Status(status),
		ContentURL: "/api/v1/assets/" + id + "/content", CreatedAt: createdAt, UpdatedAt: updatedAt,
	}
	item.Revision = assetRevision(item)
	return item
}

func assetFromListRow(row dbgen.ListAdminAssetsRow) Asset {
	return baseAsset(row.ID, row.NetworkID, row.SiteID, row.UploadedByUserID, row.ObjectKey, row.FileName, row.MimeType, row.SizeBytes, row.ChecksumSha256, row.AltText, row.Status, row.CreatedAt.Time, row.UpdatedAt.Time)
}

func assetFromInsertRow(row dbgen.InsertAssetRow) Asset {
	return baseAsset(row.ID, row.NetworkID, row.SiteID, row.UploadedByUserID, row.ObjectKey, row.FileName, row.MimeType, row.SizeBytes, row.ChecksumSha256, row.AltText, row.Status, row.CreatedAt.Time, row.UpdatedAt.Time)
}

func assetFromActiveRow(row dbgen.GetActiveAssetRow) Asset {
	return baseAsset(row.ID, row.NetworkID, row.SiteID, row.UploadedByUserID, row.ObjectKey, row.FileName, row.MimeType, row.SizeBytes, row.ChecksumSha256, row.AltText, row.Status, row.CreatedAt.Time, row.UpdatedAt.Time)
}

func assetFromAdminRow(row dbgen.GetAdminAssetRow) Asset {
	return baseAsset(row.ID, row.NetworkID, row.SiteID, row.UploadedByUserID, row.ObjectKey, row.FileName, row.MimeType, row.SizeBytes, row.ChecksumSha256, row.AltText, row.Status, row.CreatedAt.Time, row.UpdatedAt.Time)
}

func assetFromLockRow(row dbgen.LockAdminAssetsRow) Asset {
	return baseAsset(row.ID, row.NetworkID, row.SiteID, row.UploadedByUserID, row.ObjectKey, row.FileName, row.MimeType, row.SizeBytes, row.ChecksumSha256, row.AltText, row.Status, row.CreatedAt.Time, row.UpdatedAt.Time)
}

package settings

import (
	"context"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct {
	pool     *pgxpool.Pool
	resolver *tenancy.Resolver
}

func NewRepository(pool *pgxpool.Pool, resolver *tenancy.Resolver) *Repository {
	return &Repository{pool: pool, resolver: resolver}
}

func (r *Repository) GetNetworkSettings(ctx context.Context, tenant tenancy.TenantContext) (NetworkSettings, error) {
	tx, err := r.siteTransaction(ctx, tenant)
	if err != nil {
		return NetworkSettings{}, err
	}
	defer rollbackPlatformTransaction(tx)
	var value NetworkSettings
	if err := tx.QueryRow(ctx, `
		SELECT name, default_locale, default_timezone
		FROM networks
		WHERE id = $1::BIGINT`, tenant.NetworkID).Scan(&value.NetworkName, &value.Locale, &value.Timezone); err != nil {
		return NetworkSettings{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return NetworkSettings{}, err
	}
	return value, nil
}

func (r *Repository) PutNetworkSettings(ctx context.Context, tenant tenancy.TenantContext, input UpdateNetworkSettings) (NetworkSettings, error) {
	tx, err := r.siteTransaction(ctx, tenant)
	if err != nil {
		return NetworkSettings{}, err
	}
	defer rollbackPlatformTransaction(tx)
	command, err := tx.Exec(ctx, `
		UPDATE networks
		SET name = $2, default_locale = $3, default_timezone = $4
		WHERE id = $1::BIGINT`, tenant.NetworkID, input.NetworkName, input.Locale, input.Timezone)
	if err != nil {
		return NetworkSettings{}, err
	}
	if command.RowsAffected() != 1 {
		return NetworkSettings{}, pgx.ErrNoRows
	}
	if err := tx.Commit(ctx); err != nil {
		return NetworkSettings{}, err
	}
	r.invalidateTenantCache(ctx)
	return r.GetNetworkSettings(ctx, tenant)
}

func (r *Repository) GetSiteSettings(ctx context.Context, tenant tenancy.TenantContext) (SiteSettings, error) {
	tx, err := r.siteTransaction(ctx, tenant)
	if err != nil {
		return SiteSettings{}, err
	}
	defer rollbackPlatformTransaction(tx)
	value := SiteSettings{}
	var iconAssetID *string
	var iconURL *string
	err = tx.QueryRow(ctx, `
		SELECT site.name,
		       COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'tagline'), ''),
		       COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'administration_email'), ''),
		       site.default_locale,
		       COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'timezone'), network.default_timezone),
		       COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'date_format'), 'F j, Y'),
		       site.icon_asset_id::TEXT,
		       CASE WHEN site.icon_asset_id IS NULL THEN NULL
		            ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content'
		       END
		FROM sites AS site
		JOIN networks AS network ON network.id = site.network_id
		LEFT JOIN setting
		  ON setting.network_id = site.network_id
		 AND setting.site_id = site.id
		 AND setting.value_kind = 'text'
		 AND setting.setting_key IN ('tagline', 'administration_email', 'timezone', 'date_format')
		WHERE site.id = $1::BIGINT AND site.network_id = $2::BIGINT
		GROUP BY site.id, network.default_timezone`, tenant.SiteID, tenant.NetworkID).Scan(
		&value.SiteTitle,
		&value.Tagline,
		&value.AdministrationEmail,
		&value.PrimaryLocale,
		&value.Timezone,
		&value.DateFormat,
		&iconAssetID,
		&iconURL,
	)
	if err != nil {
		return SiteSettings{}, err
	}
	value.IconAssetID = iconAssetID
	value.IconURL = iconURL
	if err := tx.Commit(ctx); err != nil {
		return SiteSettings{}, err
	}
	return value, nil
}

func (r *Repository) PutSiteSettings(ctx context.Context, tenant tenancy.TenantContext, input UpdateSiteSettings) (SiteSettings, error) {
	tx, err := r.siteTransaction(ctx, tenant)
	if err != nil {
		return SiteSettings{}, err
	}
	defer rollbackPlatformTransaction(tx)
	if input.IconAssetID != nil {
		var validIcon bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM assets
				WHERE id = $1::BIGINT
				  AND network_id = $2::BIGINT
				  AND site_id = $3::BIGINT
				  AND status = 'active'
				  AND mime_type LIKE 'image/%'
			)`, *input.IconAssetID, tenant.NetworkID, tenant.SiteID).Scan(&validIcon); err != nil {
			return SiteSettings{}, err
		}
		if !validIcon {
			return SiteSettings{}, ErrInvalidInput
		}
	}
	command, err := tx.Exec(ctx, `
		UPDATE sites
		SET name = $3, default_locale = $4, icon_asset_id = $5::BIGINT
		WHERE id = $1::BIGINT AND network_id = $2::BIGINT`,
		tenant.SiteID, tenant.NetworkID, input.SiteTitle, input.PrimaryLocale, input.IconAssetID)
	if err != nil {
		return SiteSettings{}, err
	}
	if command.RowsAffected() != 1 {
		return SiteSettings{}, pgx.ErrNoRows
	}
	for key, value := range map[string]string{
		"tagline":              input.Tagline,
		"administration_email": input.AdministrationEmail,
		"timezone":             input.Timezone,
		"date_format":          input.DateFormat,
	} {
		if _, err := tx.Exec(ctx, `
			INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text)
			VALUES ($1::BIGINT, $2::BIGINT, $3, 'text', $4)
			ON CONFLICT (network_id, site_id, setting_key)
			DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
			              value_integer = NULL, value_decimal = NULL, value_boolean = NULL,
			              value_timestamp = NULL, value_json = NULL`,
			tenant.NetworkID, tenant.SiteID, key, value); err != nil {
			return SiteSettings{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return SiteSettings{}, err
	}
	r.invalidateTenantCache(ctx)
	return r.GetSiteSettings(ctx, tenant)
}

func (r *Repository) siteTransaction(ctx context.Context, tenant tenancy.TenantContext) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		rollbackPlatformTransaction(tx)
		return nil, err
	}
	return tx, nil
}

func (r *Repository) invalidateTenantCache(ctx context.Context) {
	if r.resolver == nil {
		return
	}
	invalidationContext, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = r.resolver.Invalidate(invalidationContext)
}

func rollbackPlatformTransaction(tx pgx.Tx) {
	rollbackCtx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_ = tx.Rollback(rollbackCtx)
}

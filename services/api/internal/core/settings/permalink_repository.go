package settings

import (
	"context"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
)

const (
	permalinkStructureSettingKey = "permalink_structure"
	categoryBaseSettingKey       = "category_base"
	tagBaseSettingKey            = "tag_base"
)

func (r *Repository) GetSitePermalinkSettings(ctx context.Context, tenant tenancy.TenantContext) (SitePermalinkSettings, error) {
	tx, err := r.siteTransaction(ctx, tenant)
	if err != nil {
		return SitePermalinkSettings{}, err
	}
	defer rollbackPlatformTransaction(tx)

	value, err := readSitePermalinkSettings(ctx, tx, tenant)
	if err != nil {
		return SitePermalinkSettings{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return SitePermalinkSettings{}, err
	}
	return value, nil
}

func (r *Repository) PutSitePermalinkSettings(ctx context.Context, tenant tenancy.TenantContext, input UpdateSitePermalinkSettings) (SitePermalinkSettings, error) {
	normalized, err := NormalizeSitePermalinkSettings(input)
	if err != nil {
		return SitePermalinkSettings{}, err
	}
	tx, err := r.siteTransaction(ctx, tenant)
	if err != nil {
		return SitePermalinkSettings{}, err
	}
	defer rollbackPlatformTransaction(tx)

	var siteID string
	if err := tx.QueryRow(ctx, `
		SELECT id::TEXT
		FROM sites
		WHERE id = $1::BIGINT AND network_id = $2::BIGINT
		FOR UPDATE`, tenant.SiteID, tenant.NetworkID).Scan(&siteID); err != nil {
		return SitePermalinkSettings{}, err
	}
	current, err := readSitePermalinkSettings(ctx, tx, tenant)
	if err != nil {
		return SitePermalinkSettings{}, err
	}
	if err := validatePermalinkUpdate(current, normalized); err != nil {
		return SitePermalinkSettings{}, err
	}
	if samePermalinkSettings(current, normalized) {
		if err := tx.Commit(ctx); err != nil {
			return SitePermalinkSettings{}, err
		}
		return current, nil
	}

	settings := []struct {
		key   string
		value string
	}{
		{key: permalinkStructureSettingKey, value: normalized.Structure},
		{key: categoryBaseSettingKey, value: normalized.CategoryBase},
		{key: tagBaseSettingKey, value: normalized.TagBase},
	}
	for _, setting := range settings {
		if _, err := tx.Exec(ctx, `
			INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text)
			VALUES ($1::BIGINT, $2::BIGINT, $3, 'text', $4)
			ON CONFLICT (network_id, site_id, setting_key)
			DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
			              value_integer = NULL, value_decimal = NULL, value_boolean = NULL,
			              value_timestamp = NULL, value_json = NULL`,
			tenant.NetworkID, tenant.SiteID, setting.key, setting.value); err != nil {
			return SitePermalinkSettings{}, err
		}
	}
	value := SitePermalinkSettings{
		Structure:    normalized.Structure,
		CategoryBase: normalized.CategoryBase,
		TagBase:      normalized.TagBase,
	}
	value.Revision = permalinkSettingsRevision(value)
	if err := tx.Commit(ctx); err != nil {
		return SitePermalinkSettings{}, err
	}
	return value, nil
}

func readSitePermalinkSettings(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext) (SitePermalinkSettings, error) {
	value := SitePermalinkSettings{}
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(MAX(setting.value_text) FILTER (
		           WHERE setting.setting_key = 'permalink_structure' AND setting.value_kind = 'text'
		       ), ''),
		       COALESCE(MAX(setting.value_text) FILTER (
		           WHERE setting.setting_key = 'category_base' AND setting.value_kind = 'text'
		       ), ''),
		       COALESCE(MAX(setting.value_text) FILTER (
		           WHERE setting.setting_key = 'tag_base' AND setting.value_kind = 'text'
		       ), '')
		FROM sites AS site
		LEFT JOIN setting
		  ON setting.network_id = site.network_id
		 AND setting.site_id = site.id
		 AND setting.setting_key IN ('permalink_structure', 'category_base', 'tag_base')
		WHERE site.id = $1::BIGINT AND site.network_id = $2::BIGINT
		GROUP BY site.id`, tenant.SiteID, tenant.NetworkID).Scan(
		&value.Structure,
		&value.CategoryBase,
		&value.TagBase,
	)
	if err != nil {
		return SitePermalinkSettings{}, err
	}
	value.Revision = permalinkSettingsRevision(value)
	return value, nil
}

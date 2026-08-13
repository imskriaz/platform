package admin

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct {
	pool        *pgxpool.Pool
	resolver    *tenancy.Resolver
	platformURL string
}

func NewRepository(pool *pgxpool.Pool, resolver *tenancy.Resolver, platformURL string) *Repository {
	return &Repository{pool: pool, resolver: resolver, platformURL: platformURL}
}

func (r *Repository) transaction(ctx context.Context, tenant tenancy.TenantContext) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, tenant.Scope == "platform"); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	return tx, nil
}

func (r *Repository) Dashboard(ctx context.Context, tenant tenancy.TenantContext) (Dashboard, error) {
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return Dashboard{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var value Dashboard
	err = tx.QueryRow(ctx, `SELECT (SELECT COUNT(*) FROM networks),(SELECT COUNT(*) FROM sites),(SELECT COUNT(*) FROM user_data WHERE record_type='membership' AND status='active'),(SELECT COUNT(*) FROM post WHERE status='published')`).Scan(&value.NetworkCount, &value.SiteCount, &value.ActiveUserCount, &value.PublishedPostCount)
	if err != nil {
		return Dashboard{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Dashboard{}, err
	}
	return value, nil
}

func (r *Repository) Networks(ctx context.Context, tenant tenancy.TenantContext, input ListInput) (NetworkPage, error) {
	input = normalizeListInput(input)
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return NetworkPage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var total int64
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM networks
		WHERE $1 = '' OR LOWER(name) LIKE LOWER($1) || '%' ESCAPE E'\\'`, input.Search).Scan(&total); err != nil {
		return NetworkPage{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT n.id::TEXT, n.name, n.status, n.default_locale, n.default_timezone,
		       COALESCE(primary_site.id::TEXT, ''), COALESCE(primary_site.name, ''),
		       COALESCE(primary_site.url, ''),
		       (SELECT COUNT(*) FROM sites s WHERE s.network_id = n.id),
		       (SELECT COUNT(*) FROM user_data d
		        WHERE d.network_id = n.id
		          AND d.record_type = 'membership'
		          AND d.status = 'active'),
		       n.created_at, n.updated_at
		FROM networks n
		LEFT JOIN sites primary_site
		  ON primary_site.network_id = n.id AND primary_site.is_primary
		WHERE $1 = '' OR LOWER(n.name) LIKE LOWER($1) || '%' ESCAPE E'\\'
		ORDER BY n.name, n.id
		LIMIT $2 OFFSET $3`, input.Search, input.Limit, input.Offset)
	if err != nil {
		return NetworkPage{}, err
	}
	defer rows.Close()
	items := []Network{}
	for rows.Next() {
		var item Network
		if err := rows.Scan(
			&item.ID,
			&item.Name,
			&item.Status,
			&item.DefaultLocale,
			&item.DefaultTimezone,
			&item.PrimarySiteID,
			&item.PrimarySiteName,
			&item.PrimaryURL,
			&item.SiteCount,
			&item.ActiveUserCount,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return NetworkPage{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return NetworkPage{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return NetworkPage{}, err
	}
	return NetworkPage{Items: items, Page: Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}

func (r *Repository) Sites(ctx context.Context, tenant tenancy.TenantContext, input ListInput) (SitePage, error) {
	input = normalizeListInput(input)
	if input.NetworkID != "" {
		if err := validatePositiveID(input.NetworkID, "network_id"); err != nil {
			return SitePage{}, err
		}
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return SitePage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var total int64
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM sites s
		JOIN networks n ON n.id = s.network_id
		WHERE ($1 = '' OR s.network_id = $1::BIGINT)
		  AND (
		      $2 = ''
			      OR LOWER(s.name) LIKE LOWER($2) || '%' ESCAPE E'\\'
			      OR LOWER(site_url_host(s.url)) LIKE LOWER($2) || '%' ESCAPE E'\\'
			      OR LOWER(n.name) LIKE LOWER($2) || '%' ESCAPE E'\\'
		  )`, input.NetworkID, input.Search).Scan(&total); err != nil {
		return SitePage{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT s.id::TEXT, s.network_id::TEXT, n.name, s.name, s.url,
		       CASE WHEN s.icon_asset_id IS NULL THEN ''
		            ELSE '/api/v1/assets/' || s.icon_asset_id::TEXT || '/content'
		       END,
		       ARRAY(SELECT meta.value_text FROM site_meta meta
		             WHERE meta.site_id=s.id AND LEFT(meta.meta_key,10)='url_alias.'
		             ORDER BY meta.meta_key),
		       s.is_primary, s.status, s.default_locale,
		       COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key='timezone'), n.default_timezone),
		       COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key='tagline'), ''),
		       COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key='administration_email'), ''),
		       COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key='date_format'), 'F j, Y'),
		       s.icon_asset_id::TEXT,
		       s.created_at, s.updated_at
		FROM sites s
		JOIN networks n ON n.id = s.network_id
		LEFT JOIN setting ON setting.site_id=s.id AND setting.network_id=s.network_id
		 AND setting.value_kind='text'
		 AND setting.setting_key IN ('timezone','tagline','administration_email','date_format')
		WHERE ($1 = '' OR s.network_id = $1::BIGINT)
		  AND (
		      $2 = ''
			      OR LOWER(s.name) LIKE LOWER($2) || '%' ESCAPE E'\\'
			      OR LOWER(site_url_host(s.url)) LIKE LOWER($2) || '%' ESCAPE E'\\'
			      OR LOWER(n.name) LIKE LOWER($2) || '%' ESCAPE E'\\'
		  )
		GROUP BY s.id, n.id
		ORDER BY n.name, s.name, s.id
		LIMIT $3 OFFSET $4`, input.NetworkID, input.Search, input.Limit, input.Offset)
	if err != nil {
		return SitePage{}, err
	}
	defer rows.Close()
	items := []Site{}
	for rows.Next() {
		var item Site
		if err := rows.Scan(
			&item.ID,
			&item.NetworkID,
			&item.NetworkName,
			&item.Name,
			&item.URL,
			&item.IconURL,
			&item.URLAliases,
			&item.Primary,
			&item.Status,
			&item.Locale,
			&item.Timezone,
			&item.Tagline,
			&item.AdministrationEmail,
			&item.DateFormat,
			&item.IconAssetID,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return SitePage{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return SitePage{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return SitePage{}, err
	}
	return SitePage{Items: items, Page: Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}

func (r *Repository) NetworkSites(
	ctx context.Context,
	tenant tenancy.TenantContext,
	input ListInput,
) (SitePage, error) {
	input.NetworkID = tenant.NetworkID
	return r.Sites(ctx, tenant, input)
}

func normalizeListInput(input ListInput) ListInput {
	page := pagination.Normalize(pagination.Input{Limit: input.Limit, Offset: input.Offset}, 200)
	input.Limit = page.Limit
	input.Offset = page.Offset
	input.Search = strings.TrimSpace(input.Search)
	input.NetworkID = strings.TrimSpace(input.NetworkID)
	searchRunes := []rune(input.Search)
	if len(searchRunes) > 100 {
		input.Search = string(searchRunes[:100])
	}
	input.Search = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(input.Search)
	return input
}

func (r *Repository) CreateNetwork(ctx context.Context, tenant tenancy.TenantContext, input CreateNetwork) (Resource, error) {
	input, err := normalizeCreateNetwork(input)
	if err != nil {
		return Resource{}, err
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return Resource{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var result Resource
	err = tx.QueryRow(ctx, `
		INSERT INTO networks (name, default_locale, default_timezone)
		VALUES ($1, $2, $3)
		RETURNING id::TEXT`, input.Name, input.DefaultLocale, input.DefaultTimezone).Scan(&result.ID)
	if err != nil {
		return Resource{}, err
	}
	if _, err := createSiteInTransaction(ctx, tx, result.ID, input.RootSite, "active", true); err != nil {
		return Resource{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Resource{}, err
	}
	r.invalidateTenantCache(ctx)
	return result, nil
}

func (r *Repository) CreateSite(ctx context.Context, tenant tenancy.TenantContext, input CreateSite) (Resource, error) {
	input, err := normalizeCreateSite(input)
	if err != nil {
		return Resource{}, err
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return Resource{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	result, err := createSiteInTransaction(ctx, tx, input.NetworkID, input.SiteConfiguration, input.Status, false)
	if err != nil {
		return Resource{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Resource{}, err
	}
	r.invalidateTenantCache(ctx)
	return result, nil
}

func (r *Repository) CreateNetworkSite(
	ctx context.Context,
	tenant tenancy.TenantContext,
	input CreateNetworkSite,
) (Resource, error) {
	normalized, err := normalizeCreateNetworkSite(tenant.NetworkID, input)
	if err != nil {
		return Resource{}, err
	}
	return r.CreateSite(ctx, tenant, normalized)
}

func (r *Repository) UpdateSite(ctx context.Context, tenant tenancy.TenantContext, siteID string, input UpdateSite) error {
	if err := validatePositiveID(siteID, "site_id"); err != nil {
		return err
	}
	input, err := normalizeUpdateSite(input)
	if err != nil {
		return err
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var primary bool
	var siteURL string
	if err := tx.QueryRow(ctx, `
		SELECT s.is_primary, s.url
		FROM sites s
		WHERE s.id = $1::BIGINT
		FOR UPDATE OF s`, siteID).Scan(&primary, &siteURL); err != nil {
		return err
	}
	if primary && input.Status != "active" {
		return invalid("the root Site must remain active")
	}
	if platformURLReferencesSite(r.platformURL, siteURL) &&
		(input.URL != siteURL || input.Status != "active") {
		return invalid("the Platform Site must remain active at the configured Platform URL")
	}
	if err := updateSiteInTransaction(ctx, tx, siteID, "", input.SiteConfiguration, input.Status); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	r.invalidateTenantCache(ctx)
	return nil
}

func (r *Repository) UpdateNetworkSite(
	ctx context.Context,
	tenant tenancy.TenantContext,
	siteID string,
	input UpdateNetworkSite,
) error {
	if err := validatePositiveID(tenant.NetworkID, "network_id"); err != nil {
		return err
	}
	if err := validatePositiveID(siteID, "site_id"); err != nil {
		return err
	}
	input, err := normalizeUpdateNetworkSite(input)
	if err != nil {
		return err
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var primary bool
	var siteURL string
	if err := tx.QueryRow(ctx, `SELECT is_primary,url FROM sites WHERE id=$1::BIGINT AND network_id=$2::BIGINT FOR UPDATE`, siteID, tenant.NetworkID).Scan(&primary, &siteURL); err != nil {
		return err
	}
	if primary && input.Status != "active" {
		return invalid("the root Site must remain active")
	}
	if platformURLReferencesSite(r.platformURL, siteURL) &&
		(input.URL != siteURL || input.Status != "active") {
		return invalid("the Platform Site must remain active at the configured Platform URL")
	}
	if err := updateSiteInTransaction(ctx, tx, siteID, tenant.NetworkID, input.SiteConfiguration, input.Status); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	r.invalidateTenantCache(ctx)
	return nil
}

func createSiteInTransaction(
	ctx context.Context,
	tx pgx.Tx,
	networkID string,
	configuration SiteConfiguration,
	status string,
	primary bool,
) (Resource, error) {
	if configuration.IconAssetID != nil {
		return Resource{}, invalid("icon_asset_id cannot be set until the Site has been created")
	}
	var result Resource
	err := tx.QueryRow(ctx, `
		INSERT INTO sites (network_id, name, url, is_primary, status, default_locale)
		VALUES ($1::BIGINT, $2, $3, $4, $5, $6)
		RETURNING id::TEXT`, networkID, configuration.Name, configuration.URL,
		primary, status, configuration.Locale).Scan(&result.ID)
	if err != nil {
		return Resource{}, err
	}
	if err := replaceSiteConfiguration(ctx, tx, networkID, result.ID, configuration); err != nil {
		return Resource{}, err
	}
	return result, nil
}

func updateSiteInTransaction(
	ctx context.Context,
	tx pgx.Tx,
	siteID string,
	networkID string,
	configuration SiteConfiguration,
	status string,
) error {
	if configuration.IconAssetID != nil {
		var valid bool
		err := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM assets
				WHERE id=$1::BIGINT AND site_id=$2::BIGINT
				  AND status='active' AND mime_type LIKE 'image/%'
			)`, *configuration.IconAssetID, siteID).Scan(&valid)
		if err != nil {
			return err
		}
		if !valid {
			return invalid("icon_asset_id must identify an active image owned by the Site")
		}
	}
	command, err := tx.Exec(ctx, `
		UPDATE sites SET name=$2, url=$3, status=$4, default_locale=$5,
		                 icon_asset_id=$6::BIGINT
		WHERE id=$1::BIGINT AND ($7='' OR network_id=$7::BIGINT)`,
		siteID, configuration.Name, configuration.URL, status,
		configuration.Locale, configuration.IconAssetID, networkID)
	if err != nil {
		return err
	}
	if command.RowsAffected() != 1 {
		return pgx.ErrNoRows
	}
	var ownerNetworkID string
	if err := tx.QueryRow(ctx, `SELECT network_id::TEXT FROM sites WHERE id=$1::BIGINT`, siteID).Scan(&ownerNetworkID); err != nil {
		return err
	}
	return replaceSiteConfiguration(ctx, tx, ownerNetworkID, siteID, configuration)
}

func replaceSiteConfiguration(ctx context.Context, tx pgx.Tx, networkID, siteID string, configuration SiteConfiguration) error {
	if _, err := tx.Exec(ctx, `DELETE FROM site_meta WHERE site_id=$1::BIGINT AND LEFT(meta_key,10)='url_alias.'`, siteID); err != nil {
		return err
	}
	for index, alias := range configuration.URLAliases {
		if _, err := tx.Exec(ctx, `
			INSERT INTO site_meta (network_id, site_id, meta_key, value_kind, value_text)
			VALUES ($1::BIGINT,$2::BIGINT,$3,'text',$4)`,
			networkID, siteID, fmt.Sprintf("url_alias.%03d", index+1), alias); err != nil {
			return err
		}
	}
	settings := []struct{ key, value string }{
		{"tagline", configuration.Tagline},
		{"administration_email", configuration.AdministrationEmail},
		{"timezone", configuration.Timezone},
		{"date_format", configuration.DateFormat},
	}
	for _, setting := range settings {
		if _, err := tx.Exec(ctx, `
			INSERT INTO setting (network_id,site_id,setting_key,value_kind,value_text)
			VALUES ($1::BIGINT,$2::BIGINT,$3,'text',$4)
			ON CONFLICT (network_id,site_id,setting_key) DO UPDATE
			SET value_kind='text',value_text=EXCLUDED.value_text,value_integer=NULL,
			    value_decimal=NULL,value_boolean=NULL,value_timestamp=NULL,value_json=NULL`,
			networkID, siteID, setting.key, setting.value); err != nil {
			return err
		}
	}
	return nil
}

func (r *Repository) DeleteSite(ctx context.Context, tenant tenancy.TenantContext, siteID, networkID string) error {
	if err := validatePositiveID(siteID, "site_id"); err != nil {
		return err
	}
	if networkID != "" {
		if err := validatePositiveID(networkID, "network_id"); err != nil {
			return err
		}
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var primary bool
	var canonicalURL string
	err = tx.QueryRow(ctx, `SELECT is_primary,url FROM sites WHERE id=$1::BIGINT AND ($2='' OR network_id=$2::BIGINT) FOR UPDATE`, siteID, networkID).Scan(&primary, &canonicalURL)
	if err != nil {
		return err
	}
	if primary {
		return invalid("the root Site cannot be deleted")
	}
	if platformURLReferencesSite(r.platformURL, canonicalURL) {
		return invalid("the configured Platform Site cannot be deleted")
	}
	command, err := tx.Exec(ctx, `DELETE FROM sites WHERE id=$1::BIGINT AND ($2='' OR network_id=$2::BIGINT)`, siteID, networkID)
	if err != nil {
		return err
	}
	if command.RowsAffected() != 1 {
		return pgx.ErrNoRows
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	r.invalidateTenantCache(ctx)
	return nil
}

func (r *Repository) invalidateTenantCache(ctx context.Context) {
	if r.resolver == nil {
		return
	}
	invalidationContext, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = r.resolver.Invalidate(invalidationContext)
}

func platformURLReferencesSite(platformURL, siteURL string) bool {
	return platformURL != "" && platformURL == siteURL
}

package settings

import (
	"context"
	"fmt"
	"net/url"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const platformURLKey = "platform_url"

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

func (r *Repository) GetPlatformURL(ctx context.Context) (*string, error) {
	tx, err := r.platformTransaction(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var valueKind string
	var valueText *string
	err = tx.QueryRow(ctx, `
		SELECT value_kind::TEXT, value_text
		FROM setting
		WHERE network_id IS NULL
		  AND site_id IS NULL
		  AND setting_key = $1`, platformURLKey).Scan(&valueKind, &valueText)
	if err != nil && err != pgx.ErrNoRows {
		return nil, err
	}
	if err == nil && (valueKind != "text" || valueText == nil) {
		return nil, fmt.Errorf("platform_url setting must contain a text value")
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return valueText, nil
}

func (r *Repository) PutPlatformURL(ctx context.Context, platformURL string) error {
	tx, err := r.platformTransaction(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	parsed, err := url.Parse(platformURL)
	if err != nil {
		return ErrInvalidInput
	}
	var activeRootSite bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM sites
			WHERE LOWER(hostname) = LOWER($1)
			  AND path_prefix = '/'
			  AND status = 'active'
		)`, parsed.Hostname()).Scan(&activeRootSite); err != nil {
		return err
	}
	if !activeRootSite {
		return fmt.Errorf("%w: URL must identify an active root Site", ErrInvalidInput)
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO setting (
			network_id, site_id, setting_key, value_kind, value_text
		)
		VALUES (NULL, NULL, $1, 'text', $2)
		ON CONFLICT (network_id, site_id, setting_key)
		DO UPDATE SET
			value_kind = 'text',
			value_text = EXCLUDED.value_text,
			value_integer = NULL,
			value_decimal = NULL,
			value_boolean = NULL,
			value_timestamp = NULL,
			value_json = NULL`, platformURLKey, platformURL)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) platformTransaction(ctx context.Context) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenancy.TenantContext{Scope: "platform"}, true); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	return tx, nil
}

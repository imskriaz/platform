package settings

import (
	"context"
	"fmt"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const platformURLKey = "platform_url"
const platformURLLockKey = "setting.platform_url"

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
	defer rollbackPlatformTransaction(tx)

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
	defer rollbackPlatformTransaction(tx)
	if err := LockPlatformURL(ctx, tx); err != nil {
		return err
	}
	var activeCanonicalRoot bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM sites
			JOIN networks ON networks.id = sites.network_id
			WHERE sites.url = $1
			  AND site_url_path_prefix(sites.url) = '/'
			  AND sites.status = 'active'
			  AND networks.status = 'active'
		)`, platformURL).Scan(&activeCanonicalRoot); err != nil {
		return err
	}
	if !activeCanonicalRoot {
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

// LockPlatformURL serializes every update that can change either the Platform
// URL or the Site address it references. Settings and Site administration use
// this one lock authority before checking their cross-table invariant.
func LockPlatformURL(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, platformURLLockKey)
	return err
}

func rollbackPlatformTransaction(tx pgx.Tx) {
	rollbackCtx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_ = tx.Rollback(rollbackCtx)
}

func (r *Repository) platformTransaction(ctx context.Context) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenancy.TenantContext{Scope: "platform"}, true); err != nil {
		rollbackPlatformTransaction(tx)
		return nil, err
	}
	return tx, nil
}

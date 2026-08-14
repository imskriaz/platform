package taxonomy

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

const termColumns = `id::TEXT, network_id::TEXT, parent_term_id::TEXT, taxonomy, name, slug,
	COALESCE(description, ''), sort_order, status, 0::BIGINT, created_at, updated_at`

const countedTermColumns = `term.id::TEXT, term.network_id::TEXT, term.parent_term_id::TEXT, term.taxonomy, term.name, term.slug,
	COALESCE(term.description, ''), term.sort_order, term.status,
	(SELECT COUNT(*) FROM term_relationship relationship WHERE relationship.network_id=term.network_id AND relationship.term_id=term.id),
	term.created_at, term.updated_at`

func scanTerm(row pgx.Row) (Term, error) {
	var item Term
	var parentID *string
	err := row.Scan(&item.ID, &item.NetworkID, &parentID, &item.Taxonomy, &item.Name, &item.Slug,
		&item.Description, &item.SortOrder, &item.Status, &item.PostCount, &item.CreatedAt, &item.UpdatedAt)
	if err == nil {
		item.ParentTermID = parentID
		item.Revision = revision(item)
	}
	return item, err
}

func revision(item Term) string {
	parentID := ""
	if item.ParentTermID != nil {
		parentID = *item.ParentTermID
	}
	digest := sha256.Sum256([]byte(strings.Join([]string{
		item.ID, item.NetworkID, parentID, item.Taxonomy, item.Name, item.Slug, item.Description,
		strconv.Itoa(item.SortOrder), item.Status, item.UpdatedAt.UTC().Format("2006-01-02T15:04:05.999999999Z07:00"),
	}, "\x00")))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func (r *Repository) List(ctx context.Context, tenant tenancy.TenantContext, input ListInput) (Page, error) {
	input, err := normalizeListInput(input)
	if err != nil {
		return Page{}, err
	}
	page := pagination.Normalize(pagination.Input{Limit: input.Limit, Offset: input.Offset}, 50)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Page{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Page{}, err
	}
	search := "%" + escapeLike(input.Search) + "%"
	where := `network_id = $1::BIGINT AND taxonomy = $2 AND ($3 = '' OR status = $3)
		AND ($4 = '' OR name ILIKE $5 ESCAPE E'\\' OR slug ILIKE $5 ESCAPE E'\\')`
	arguments := []any{tenant.NetworkID, input.Taxonomy, input.Status, input.Search, search}
	var total int64
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM term WHERE `+where, arguments...).Scan(&total); err != nil {
		return Page{}, err
	}
	rows, err := tx.Query(ctx, `SELECT `+countedTermColumns+` FROM term term WHERE `+where+` ORDER BY sort_order, name, id LIMIT $6 OFFSET $7`, append(arguments, page.Limit, page.Offset)...)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	items := []Term{}
	for rows.Next() {
		item, err := scanTerm(rows)
		if err != nil {
			return Page{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return Page{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Page{}, err
	}
	return Page{Items: items, Page: pagination.Page{Limit: page.Limit, Offset: page.Offset, Total: total}}, nil
}

func (r *Repository) Get(ctx context.Context, tenant tenancy.TenantContext, id string) (Term, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Term{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Term{}, err
	}
	item, err := scanTerm(tx.QueryRow(ctx, `SELECT `+countedTermColumns+` FROM term term WHERE network_id = $1::BIGINT AND id = $2::BIGINT`, tenant.NetworkID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Term{}, ErrNotFound
	}
	if err != nil {
		return Term{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Term{}, err
	}
	return item, nil
}

func (r *Repository) Create(ctx context.Context, tenant tenancy.TenantContext, input CreateInput) (Term, error) {
	input, err := normalizeCreateInput(input)
	if err != nil {
		return Term{}, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Term{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Term{}, err
	}
	if err := validateParent(ctx, tx, tenant.NetworkID, input.Taxonomy, "", input.ParentTermID); err != nil {
		return Term{}, err
	}
	item, err := scanTerm(tx.QueryRow(ctx, `INSERT INTO term (network_id,parent_term_id,taxonomy,name,slug,description,sort_order)
		VALUES ($1::BIGINT,$2::BIGINT,$3,$4,$5,NULLIF($6,''),$7) RETURNING `+termColumns,
		tenant.NetworkID, input.ParentTermID, input.Taxonomy, input.Name, input.Slug, input.Description, input.SortOrder))
	if err != nil {
		return Term{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Term{}, err
	}
	return item, nil
}

func (r *Repository) Update(ctx context.Context, tenant tenancy.TenantContext, id string, input UpdateInput) (Term, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Term{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Term{}, err
	}
	current, err := scanTerm(tx.QueryRow(ctx, `SELECT `+termColumns+` FROM term WHERE network_id = $1::BIGINT AND id = $2::BIGINT FOR UPDATE`, tenant.NetworkID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Term{}, ErrNotFound
	}
	if err != nil {
		return Term{}, err
	}
	input, err = normalizeUpdateInput(input, current.Taxonomy)
	if err != nil {
		return Term{}, err
	}
	if current.Revision != input.Revision {
		return Term{}, ErrConflict
	}
	if err := validateParent(ctx, tx, tenant.NetworkID, current.Taxonomy, id, input.ParentTermID); err != nil {
		return Term{}, err
	}
	item, err := scanTerm(tx.QueryRow(ctx, `UPDATE term SET parent_term_id=$3::BIGINT,name=$4,slug=$5,description=NULLIF($6,''),sort_order=$7,status=$8
		WHERE network_id=$1::BIGINT AND id=$2::BIGINT RETURNING `+termColumns,
		tenant.NetworkID, id, input.ParentTermID, input.Name, input.Slug, input.Description, input.SortOrder, input.Status))
	if err != nil {
		return Term{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Term{}, err
	}
	return item, nil
}

func (r *Repository) Delete(ctx context.Context, tenant tenancy.TenantContext, id, expectedRevision string) error {
	if !revisionPattern.MatchString(expectedRevision) {
		return ErrInvalidInput
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return err
	}
	current, err := scanTerm(tx.QueryRow(ctx, `SELECT `+termColumns+` FROM term WHERE network_id=$1::BIGINT AND id=$2::BIGINT FOR UPDATE`, tenant.NetworkID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if current.Revision != expectedRevision {
		return ErrConflict
	}
	var children int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM term WHERE network_id=$1::BIGINT AND parent_term_id=$2::BIGINT`, tenant.NetworkID, id).Scan(&children); err != nil {
		return err
	}
	if children != 0 {
		return ErrInUse
	}
	if _, err := tx.Exec(ctx, `DELETE FROM term WHERE network_id=$1::BIGINT AND id=$2::BIGINT`, tenant.NetworkID, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func validateParent(ctx context.Context, tx pgx.Tx, networkID, taxonomy, termID string, parentID *string) error {
	if parentID == nil {
		return nil
	}
	if termID != "" && *parentID == termID {
		return ErrInvalidInput
	}
	var parentTaxonomy string
	if err := tx.QueryRow(ctx, `SELECT taxonomy FROM term WHERE network_id=$1::BIGINT AND id=$2::BIGINT`, networkID, *parentID).Scan(&parentTaxonomy); errors.Is(err, pgx.ErrNoRows) {
		return ErrInvalidInput
	} else if err != nil {
		return err
	}
	if parentTaxonomy != taxonomy {
		return ErrInvalidInput
	}
	if termID == "" {
		return nil
	}
	var cycle bool
	if err := tx.QueryRow(ctx, `WITH RECURSIVE descendants AS (
		SELECT id FROM term WHERE network_id=$1::BIGINT AND parent_term_id=$2::BIGINT
		UNION ALL SELECT child.id FROM term child JOIN descendants parent ON child.parent_term_id=parent.id WHERE child.network_id=$1::BIGINT
	) SELECT EXISTS(SELECT 1 FROM descendants WHERE id=$3::BIGINT)`, networkID, termID, *parentID).Scan(&cycle); err != nil {
		return err
	}
	if cycle {
		return ErrInvalidInput
	}
	return nil
}

func escapeLike(value string) string {
	value = strings.ReplaceAll(value, `\`, `\\`)
	value = strings.ReplaceAll(value, `%`, `\%`)
	return strings.ReplaceAll(value, `_`, `\_`)
}

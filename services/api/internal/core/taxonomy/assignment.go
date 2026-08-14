package taxonomy

import (
	"context"
	"errors"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
)

type PostOwner struct {
	AuthorUserID string
	PostType     string
}

func (r *Repository) PostOwner(ctx context.Context, tenant tenancy.TenantContext, postID string) (PostOwner, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return PostOwner{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return PostOwner{}, err
	}
	var owner PostOwner
	err = tx.QueryRow(ctx, `SELECT COALESCE(author_user_id::TEXT,''), post_type FROM post
		WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::BIGINT`, tenant.NetworkID, tenant.SiteID, postID).Scan(&owner.AuthorUserID, &owner.PostType)
	if errors.Is(err, pgx.ErrNoRows) {
		return PostOwner{}, ErrNotFound
	}
	if err != nil {
		return PostOwner{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return PostOwner{}, err
	}
	return owner, nil
}

func (r *Repository) Assignment(ctx context.Context, tenant tenancy.TenantContext, postID, taxonomy string) (Assignment, error) {
	if !validID(postID) || !validTaxonomy(taxonomy) {
		return Assignment{}, ErrInvalidInput
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Assignment{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Assignment{}, err
	}
	if _, err := lockPost(ctx, tx, tenant, postID); err != nil {
		return Assignment{}, err
	}
	ids, err := assignedIDs(ctx, tx, tenant.NetworkID, postID, taxonomy)
	if err != nil {
		return Assignment{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Assignment{}, err
	}
	return Assignment{Taxonomy: taxonomy, TermIDs: ids}, nil
}

func (r *Repository) ReplaceAssignment(ctx context.Context, tenant tenancy.TenantContext, postID string, input ReplaceAssignmentInput) (Assignment, error) {
	input, err := normalizeAssignment(input)
	if err != nil || !validID(postID) {
		return Assignment{}, ErrInvalidInput
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Assignment{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Assignment{}, err
	}
	if _, err := lockPost(ctx, tx, tenant, postID); err != nil {
		return Assignment{}, err
	}
	current, err := assignedIDs(ctx, tx, tenant.NetworkID, postID, input.Taxonomy)
	if err != nil {
		return Assignment{}, err
	}
	if !equalIDs(current, input.ExpectedTermIDs) {
		return Assignment{}, ErrConflict
	}
	if len(input.TermIDs) > 0 {
		var count int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM term WHERE network_id=$1::BIGINT AND taxonomy=$2 AND id=ANY($3::BIGINT[]) AND (status='active' OR id=ANY($4::BIGINT[]))`, tenant.NetworkID, input.Taxonomy, numericIDs(input.TermIDs), numericIDs(input.ExpectedTermIDs)).Scan(&count); err != nil {
			return Assignment{}, err
		}
		if count != len(input.TermIDs) {
			return Assignment{}, ErrInvalidInput
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM term_relationship USING term
		WHERE term_relationship.network_id=$1::BIGINT AND term_relationship.post_id=$2::BIGINT
		AND term.id=term_relationship.term_id AND term.network_id=term_relationship.network_id AND term.taxonomy=$3`, tenant.NetworkID, postID, input.Taxonomy); err != nil {
		return Assignment{}, err
	}
	for index, termID := range input.TermIDs {
		if _, err := tx.Exec(ctx, `INSERT INTO term_relationship (network_id,term_id,post_id,sort_order) VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4)`, tenant.NetworkID, termID, postID, index); err != nil {
			return Assignment{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return Assignment{}, err
	}
	return Assignment{Taxonomy: input.Taxonomy, TermIDs: input.TermIDs}, nil
}

func lockPost(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, postID string) (PostOwner, error) {
	var owner PostOwner
	err := tx.QueryRow(ctx, `SELECT COALESCE(author_user_id::TEXT,''),post_type FROM post
		WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::BIGINT FOR UPDATE`, tenant.NetworkID, tenant.SiteID, postID).Scan(&owner.AuthorUserID, &owner.PostType)
	if errors.Is(err, pgx.ErrNoRows) {
		return PostOwner{}, ErrNotFound
	}
	if err != nil {
		return PostOwner{}, err
	}
	return owner, nil
}

func assignedIDs(ctx context.Context, tx pgx.Tx, networkID, postID, taxonomy string) ([]string, error) {
	rows, err := tx.Query(ctx, `SELECT relationship.term_id::TEXT FROM term_relationship relationship
		JOIN term ON term.id=relationship.term_id AND term.network_id=relationship.network_id
		WHERE relationship.network_id=$1::BIGINT AND relationship.post_id=$2::BIGINT AND term.taxonomy=$3
		ORDER BY relationship.term_id`, networkID, postID, taxonomy)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

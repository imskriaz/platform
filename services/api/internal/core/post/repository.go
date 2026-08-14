package post

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

const postColumns = `id::TEXT, network_id::TEXT, site_id::TEXT, COALESCE(author_user_id::TEXT, ''),
	COALESCE((SELECT membership.member_slug FROM user_data AS membership WHERE membership.network_id=post.network_id AND membership.user_id=post.author_user_id AND membership.record_type='membership'), ''),
	post_type, locale,
	(SELECT site.default_locale FROM sites AS site WHERE site.network_id=post.network_id AND site.id=post.site_id), translation_group_id::TEXT,
	COALESCE((SELECT jsonb_agg(jsonb_build_object('post_id', translated.id::TEXT, 'locale', translated.locale, 'title', translated.title, 'status', translated.status) ORDER BY translated.locale, translated.id)
		FROM post AS translated WHERE translated.network_id=post.network_id AND translated.site_id=post.site_id AND translated.translation_group_id=post.translation_group_id AND translated.id<>post.id), '[]'::jsonb),
	title, slug,
	COALESCE(excerpt, ''), body_markdown,
	ARRAY(SELECT relationship.term_id::TEXT FROM term_relationship relationship JOIN term ON term.id=relationship.term_id AND term.network_id=relationship.network_id WHERE relationship.network_id=post.network_id AND relationship.post_id=post.id AND term.taxonomy='category' ORDER BY relationship.term_id),
	ARRAY(SELECT relationship.term_id::TEXT FROM term_relationship relationship JOIN term ON term.id=relationship.term_id AND term.network_id=relationship.network_id WHERE relationship.network_id=post.network_id AND relationship.post_id=post.id AND term.taxonomy='tag' ORDER BY relationship.term_id),
	COALESCE((SELECT category.slug FROM term_relationship relationship JOIN term AS category ON category.id=relationship.term_id AND category.network_id=relationship.network_id WHERE relationship.network_id=post.network_id AND relationship.post_id=post.id AND category.taxonomy='category' ORDER BY relationship.sort_order, relationship.term_id LIMIT 1), ''),
	ARRAY(SELECT distribution.target_site_id::TEXT FROM post_distribution AS distribution WHERE distribution.network_id=post.network_id AND distribution.site_id=post.site_id AND distribution.post_id=post.id ORDER BY distribution.target_site_id),
	status, visibility, published_at, created_at, updated_at`

func scanPost(row pgx.Row) (Post, error) {
	var item Post
	var translations json.RawMessage
	err := row.Scan(&item.ID, &item.NetworkID, &item.SiteID, &item.AuthorUserID, &item.AuthorSlug, &item.PostType, &item.Locale, &item.PrimaryLocale, &item.TranslationGroupID,
		&translations, &item.Title, &item.Slug, &item.Excerpt, &item.BodyMarkdown, &item.CategoryTermIDs, &item.TagTermIDs,
		&item.PrimaryCategorySlug, &item.DistributionSiteIDs, &item.Status, &item.Visibility, &item.PublishedAt, &item.CreatedAt, &item.UpdatedAt)
	if err == nil {
		err = json.Unmarshal(translations, &item.Translations)
	}
	if err == nil {
		item.Revision = revision(item)
	}
	return item, err
}

func revision(item Post) string {
	publishedAt := ""
	if item.PublishedAt != nil {
		publishedAt = item.PublishedAt.UTC().Format(time.RFC3339Nano)
	}
	digest := sha256.Sum256([]byte(strings.Join([]string{
		item.ID, item.AuthorUserID, item.PostType, item.Locale, item.TranslationGroupID, item.Title, item.Slug, item.Excerpt,
		item.BodyMarkdown, strings.Join(item.CategoryTermIDs, ","), strings.Join(item.TagTermIDs, ","),
		strings.Join(item.DistributionSiteIDs, ","),
		item.Status, item.Visibility, publishedAt, item.UpdatedAt.UTC().Format(time.RFC3339Nano),
	}, "\x00")))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func (r *Repository) ListPublished(ctx context.Context, tenant tenancy.TenantContext, input pagination.Input) (PublishedPage, error) {
	input = pagination.Normalize(input, 50)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return PublishedPage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return PublishedPage{}, err
	}
	var total int64
	visibility := `post.network_id = $1::BIGINT AND post.status = 'published' AND post.visibility='public' AND post.published_at<=NOW() AND (post.site_id = $2::BIGINT OR EXISTS (
		SELECT 1 FROM post_distribution distribution WHERE distribution.network_id=post.network_id AND distribution.post_id=post.id AND distribution.target_site_id=$2::BIGINT))`
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM post WHERE `+visibility, tenant.NetworkID, tenant.SiteID).Scan(&total); err != nil {
		return PublishedPage{}, err
	}
	rows, err := tx.Query(ctx, `SELECT `+postColumns+` FROM post WHERE `+visibility+` ORDER BY COALESCE(post.published_at, post.created_at) DESC, post.id DESC LIMIT $3 OFFSET $4`, tenant.NetworkID, tenant.SiteID, input.Limit, input.Offset)
	if err != nil {
		return PublishedPage{}, err
	}
	defer rows.Close()
	items, err := scanPosts(rows)
	if err != nil {
		return PublishedPage{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return PublishedPage{}, err
	}
	published := make([]PublishedPost, 0, len(items))
	for _, item := range items {
		published = append(published, PublishedPost{
			ID: item.ID, AuthorUserID: item.AuthorUserID, AuthorSlug: item.AuthorSlug, PostType: item.PostType, SourceSiteID: item.SiteID, Locale: item.Locale, PrimaryLocale: item.PrimaryLocale, Title: item.Title, Slug: item.Slug, Excerpt: item.Excerpt,
			BodyMarkdown: item.BodyMarkdown, CategoryTermIDs: item.CategoryTermIDs, TagTermIDs: item.TagTermIDs,
			PrimaryCategorySlug: item.PrimaryCategorySlug,
			Status:              item.Status, Visibility: item.Visibility, PublishedAt: item.PublishedAt,
			CreatedAt: item.CreatedAt, UpdatedAt: item.UpdatedAt,
		})
	}
	return PublishedPage{Items: published, Page: pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}

func (r *Repository) ListAdmin(ctx context.Context, tenant tenancy.TenantContext, input ListInput, access AccessFilter) (Page, error) {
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
	where := `network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_type = $3
		AND ($4 = '' OR status = $4) AND ($5 = '' OR title ILIKE $6 ESCAPE E'\\' OR slug ILIKE $6 ESCAPE E'\\')
		AND (($7::BOOLEAN AND author_user_id = $8::BIGINT) OR ($9::BOOLEAN AND author_user_id IS DISTINCT FROM $8::BIGINT))
		AND (status = 'published' OR $10::BOOLEAN)`
	arguments := []any{tenant.NetworkID, tenant.SiteID, input.PostType, input.Status, input.Search, search, access.ReadOwn, access.UserID, access.ReadOthers, access.ReadUnpublished}
	var total int64
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM post WHERE `+where, arguments...).Scan(&total); err != nil {
		return Page{}, err
	}
	arguments = append(arguments, page.Limit, page.Offset)
	rows, err := tx.Query(ctx, `SELECT `+postColumns+` FROM post WHERE `+where+` ORDER BY updated_at DESC, id DESC LIMIT $11 OFFSET $12`, arguments...)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	items, err := scanPosts(rows)
	if err != nil {
		return Page{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Page{}, err
	}
	return Page{Items: items, Page: pagination.Page{Limit: page.Limit, Offset: page.Offset, Total: total}}, nil
}

func (r *Repository) Get(ctx context.Context, tenant tenancy.TenantContext, id string) (Post, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Post{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Post{}, err
	}
	item, err := scanPost(tx.QueryRow(ctx, `SELECT `+postColumns+` FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT`, tenant.NetworkID, tenant.SiteID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Post{}, ErrNotFound
	}
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, err
	}
	return item, nil
}

func (r *Repository) Create(ctx context.Context, tenant tenancy.TenantContext, userID string, input CreateInput) (Post, error) {
	input, err := normalizeCreateInput(input)
	if err != nil {
		return Post{}, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Post{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Post{}, err
	}
	translationGroupID, err := resolveTranslationGroup(ctx, tx, tenant, "", input.PostType, input.Locale, input.TranslationPostID, "")
	if err != nil {
		return Post{}, err
	}
	var id string
	if err := tx.QueryRow(ctx, `INSERT INTO post (network_id,site_id,author_user_id,post_type,locale,translation_group_id,title,slug,excerpt,body_markdown,status,visibility) VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5,$6,$7,$8,NULLIF($9,''),$10,'draft',$11) RETURNING id::TEXT`, tenant.NetworkID, tenant.SiteID, userID, input.PostType, input.Locale, translationGroupID, input.Title, input.Slug, input.Excerpt, input.BodyMarkdown, input.Visibility).Scan(&id); err != nil {
		return Post{}, err
	}
	if err := replaceTaxonomy(ctx, tx, tenant.NetworkID, id, "category", nil, input.CategoryTermIDs); err != nil {
		return Post{}, err
	}
	if err := replaceTaxonomy(ctx, tx, tenant.NetworkID, id, "tag", nil, input.TagTermIDs); err != nil {
		return Post{}, err
	}
	if err := replaceDistribution(ctx, tx, tenant, id, input.DistributionSiteIDs); err != nil {
		return Post{}, err
	}
	item, err := scanPost(tx.QueryRow(ctx, `SELECT `+postColumns+` FROM post WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::BIGINT`, tenant.NetworkID, tenant.SiteID, id))
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, err
	}
	return item, nil
}

func (r *Repository) Update(ctx context.Context, tenant tenancy.TenantContext, id string, input UpdateInput) (Post, error) {
	input, err := normalizeUpdateInput(input)
	if err != nil {
		return Post{}, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Post{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Post{}, err
	}
	current, err := scanPost(tx.QueryRow(ctx, `SELECT `+postColumns+` FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT FOR UPDATE`, tenant.NetworkID, tenant.SiteID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Post{}, ErrNotFound
	}
	if err != nil {
		return Post{}, err
	}
	if current.Revision != input.Revision {
		if sameUpdate(current, input) {
			if err := tx.Commit(ctx); err != nil {
				return Post{}, err
			}
			return current, nil
		}
		return Post{}, ErrConflict
	}
	if !equalTermIDs(current.CategoryTermIDs, input.ExpectedCategoryTermIDs) || !equalTermIDs(current.TagTermIDs, input.ExpectedTagTermIDs) {
		return Post{}, ErrConflict
	}
	translationGroupID, err := resolveTranslationGroup(ctx, tx, tenant, id, current.PostType, input.Locale, input.TranslationPostID, current.TranslationGroupID)
	if err != nil {
		return Post{}, err
	}
	if _, err := tx.Exec(ctx, `UPDATE post SET locale = $4, translation_group_id = $5, title = $6, slug = $7, excerpt = NULLIF($8, ''), body_markdown = $9, status = $10::VARCHAR, visibility=$11::VARCHAR,
		published_at = CASE WHEN $10::VARCHAR = 'published' THEN COALESCE($12::TIMESTAMPTZ, published_at, NOW()) ELSE published_at END
		WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT`, tenant.NetworkID, tenant.SiteID, id, input.Locale, translationGroupID, input.Title, input.Slug, input.Excerpt, input.BodyMarkdown, input.Status, input.Visibility, input.PublishedAt); err != nil {
		return Post{}, err
	}
	if err := replaceTaxonomy(ctx, tx, tenant.NetworkID, id, "category", input.ExpectedCategoryTermIDs, input.CategoryTermIDs); err != nil {
		return Post{}, err
	}
	if err := replaceTaxonomy(ctx, tx, tenant.NetworkID, id, "tag", input.ExpectedTagTermIDs, input.TagTermIDs); err != nil {
		return Post{}, err
	}
	if err := replaceDistribution(ctx, tx, tenant, id, input.DistributionSiteIDs); err != nil {
		return Post{}, err
	}
	item, err := scanPost(tx.QueryRow(ctx, `SELECT `+postColumns+` FROM post WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::BIGINT`, tenant.NetworkID, tenant.SiteID, id))
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, err
	}
	return item, nil
}

func sameUpdate(current Post, input UpdateInput) bool {
	translationGroupUnchanged := input.TranslationPostID == nil && len(current.Translations) == 0
	if input.TranslationPostID != nil {
		for _, translation := range current.Translations {
			if translation.PostID == *input.TranslationPostID {
				translationGroupUnchanged = true
				break
			}
		}
	}
	publishedAtUnchanged := input.Status != StatusPublished || input.PublishedAt == nil && current.PublishedAt != nil ||
		input.PublishedAt != nil && current.PublishedAt != nil && input.PublishedAt.Equal(*current.PublishedAt)
	return current.Locale == input.Locale && translationGroupUnchanged && current.Title == input.Title && current.Slug == input.Slug && current.Excerpt == input.Excerpt &&
		current.BodyMarkdown == input.BodyMarkdown && current.Status == input.Status && current.Visibility == input.Visibility && publishedAtUnchanged &&
		equalTermIDs(current.CategoryTermIDs, input.CategoryTermIDs) && equalTermIDs(current.TagTermIDs, input.TagTermIDs) &&
		equalTermIDs(current.DistributionSiteIDs, input.DistributionSiteIDs)
}

func resolveTranslationGroup(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, currentPostID, postType, locale string, translationPostID *string, currentGroupID string) (int64, error) {
	if translationPostID != nil {
		if *translationPostID == currentPostID {
			return 0, ErrInvalidInput
		}
		var groupID int64
		var targetType, targetLocale string
		err := tx.QueryRow(ctx, `SELECT translation_group_id, post_type, locale FROM post WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::BIGINT FOR SHARE`, tenant.NetworkID, tenant.SiteID, *translationPostID).Scan(&groupID, &targetType, &targetLocale)
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, ErrInvalidInput
		}
		if err != nil {
			return 0, err
		}
		if targetType != postType || targetLocale == locale {
			return 0, ErrInvalidInput
		}
		var duplicate bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM post WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND translation_group_id=$3 AND locale=$4 AND ($5='' OR id<>$5::BIGINT))`, tenant.NetworkID, tenant.SiteID, groupID, locale, currentPostID).Scan(&duplicate); err != nil {
			return 0, err
		}
		if duplicate {
			return 0, ErrConflict
		}
		return groupID, nil
	}
	if currentPostID != "" {
		var members int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM post WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND translation_group_id=$3::BIGINT`, tenant.NetworkID, tenant.SiteID, currentGroupID).Scan(&members); err != nil {
			return 0, err
		}
		if members == 1 {
			value, err := strconv.ParseInt(currentGroupID, 10, 64)
			return value, err
		}
	}
	var groupID int64
	if err := tx.QueryRow(ctx, `SELECT nextval('post_translation_group_id_seq')`).Scan(&groupID); err != nil {
		return 0, err
	}
	return groupID, nil
}

func replaceDistribution(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, postID string, siteIDs []string) error {
	if len(siteIDs) > 0 {
		var count int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM sites WHERE network_id=$1::BIGINT AND id=ANY($2::BIGINT[]) AND id<>$3::BIGINT AND status='active'`, tenant.NetworkID, numericTermIDs(siteIDs), tenant.SiteID).Scan(&count); err != nil {
			return err
		}
		if count != len(siteIDs) {
			return ErrInvalidInput
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM post_distribution WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_id=$3::BIGINT`, tenant.NetworkID, tenant.SiteID, postID); err != nil {
		return err
	}
	for _, siteID := range siteIDs {
		if _, err := tx.Exec(ctx, `INSERT INTO post_distribution(network_id,site_id,post_id,target_site_id) VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::BIGINT)`, tenant.NetworkID, tenant.SiteID, postID, siteID); err != nil {
			return err
		}
	}
	return nil
}

func (r *Repository) EditorOptions(ctx context.Context, tenant tenancy.TenantContext, input EditorOptionsInput, access AccessFilter) (EditorOptions, error) {
	input, err := normalizeEditorOptionsInput(input)
	if err != nil {
		return EditorOptions{}, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return EditorOptions{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return EditorOptions{}, err
	}
	result := EditorOptions{NetworkID: tenant.NetworkID, NetworkName: tenant.NetworkName, DistributionSites: []SiteOption{}, TranslationCandidates: []TranslationCandidate{}}
	if err := tx.QueryRow(ctx, `SELECT default_locale FROM sites WHERE network_id=$1::BIGINT AND id=$2::BIGINT AND status='active'`, tenant.NetworkID, tenant.SiteID).Scan(&result.PrimaryLocale); err != nil {
		return EditorOptions{}, err
	}
	siteRows, err := tx.Query(ctx, `SELECT id::TEXT,name,url,default_locale FROM sites WHERE network_id=$1::BIGINT AND id<>$2::BIGINT AND status='active' ORDER BY is_primary DESC,name,id LIMIT 100`, tenant.NetworkID, tenant.SiteID)
	if err != nil {
		return EditorOptions{}, err
	}
	for siteRows.Next() {
		var site SiteOption
		if err := siteRows.Scan(&site.ID, &site.Name, &site.URL, &site.PrimaryLocale); err != nil {
			siteRows.Close()
			return EditorOptions{}, err
		}
		result.DistributionSites = append(result.DistributionSites, site)
	}
	if err := siteRows.Err(); err != nil {
		siteRows.Close()
		return EditorOptions{}, err
	}
	siteRows.Close()
	search := "%" + escapeLike(input.Search) + "%"
	candidateRows, err := tx.Query(ctx, `
		SELECT id::TEXT,locale,title,status
		FROM post
		WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_type=$3
		  AND ($4='' OR locale<>$4)
		  AND ($5='' OR id<>$5::BIGINT)
		  AND ($6='' OR title ILIKE $7 ESCAPE E'\\' OR slug ILIKE $7 ESCAPE E'\\')
		  AND (($8::BOOLEAN AND author_user_id=$9::BIGINT) OR ($10::BOOLEAN AND author_user_id IS DISTINCT FROM $9::BIGINT))
		  AND (status='published' OR $11::BOOLEAN)
		  AND status<>'archived'
		ORDER BY updated_at DESC,id DESC LIMIT $12`, tenant.NetworkID, tenant.SiteID, input.PostType, input.Locale, input.ExcludePostID,
		input.Search, search, access.ReadOwn, access.UserID, access.ReadOthers, access.ReadUnpublished, input.Limit)
	if err != nil {
		return EditorOptions{}, err
	}
	defer candidateRows.Close()
	for candidateRows.Next() {
		var candidate TranslationCandidate
		if err := candidateRows.Scan(&candidate.PostID, &candidate.Locale, &candidate.Title, &candidate.Status); err != nil {
			return EditorOptions{}, err
		}
		result.TranslationCandidates = append(result.TranslationCandidates, candidate)
	}
	if err := candidateRows.Err(); err != nil {
		return EditorOptions{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return EditorOptions{}, err
	}
	return result, nil
}

func equalTermIDs(left, right []string) bool {
	if len(left) != len(right) {
		return false
	}
	for index := range left {
		if left[index] != right[index] {
			return false
		}
	}
	return true
}

func replaceTaxonomy(ctx context.Context, tx pgx.Tx, networkID, postID, taxonomy string, expectedTermIDs, termIDs []string) error {
	if len(termIDs) > 0 {
		var count int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM term WHERE network_id=$1::BIGINT AND taxonomy=$2 AND id=ANY($3::BIGINT[]) AND (status='active' OR id=ANY($4::BIGINT[]))`, networkID, taxonomy, numericTermIDs(termIDs), numericTermIDs(expectedTermIDs)).Scan(&count); err != nil {
			return err
		}
		if count != len(termIDs) {
			return ErrInvalidInput
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM term_relationship USING term WHERE term_relationship.network_id=$1::BIGINT AND term_relationship.post_id=$2::BIGINT AND term.id=term_relationship.term_id AND term.network_id=term_relationship.network_id AND term.taxonomy=$3`, networkID, postID, taxonomy); err != nil {
		return err
	}
	for index, termID := range termIDs {
		if _, err := tx.Exec(ctx, `INSERT INTO term_relationship(network_id,term_id,post_id,sort_order) VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4)`, networkID, termID, postID, index); err != nil {
			return err
		}
	}
	return nil
}

func numericTermIDs(values []string) []int64 {
	result := make([]int64, len(values))
	for index, value := range values {
		result[index], _ = strconv.ParseInt(value, 10, 64)
	}
	return result
}

func (r *Repository) DeleteArchived(ctx context.Context, tenant tenancy.TenantContext, id, expectedRevision string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return err
	}
	current, err := scanPost(tx.QueryRow(ctx, `SELECT `+postColumns+` FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT FOR UPDATE`, tenant.NetworkID, tenant.SiteID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if current.Revision != expectedRevision {
		return ErrConflict
	}
	if current.Status != StatusArchived {
		return ErrInvalidInput
	}
	if _, err := tx.Exec(ctx, `DELETE FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT`, tenant.NetworkID, tenant.SiteID, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func scanPosts(rows pgx.Rows) ([]Post, error) {
	items := []Post{}
	for rows.Next() {
		item, err := scanPost(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func escapeLike(value string) string {
	value = strings.ReplaceAll(value, `\`, `\\`)
	value = strings.ReplaceAll(value, `%`, `\%`)
	return strings.ReplaceAll(value, `_`, `\_`)
}

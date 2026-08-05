package admin

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool, now: func() time.Time { return time.Now().UTC() }}
}

func (s *Service) inTenantTx(ctx context.Context, tenant tenancy.TenantContext, fn func(pgx.Tx) error) error {
	if err := validateTenantScope(tenant); err != nil {
		return err
	}
	return tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		if err := verifySiteBelongsToNetwork(ctx, tx, tenant); err != nil {
			return err
		}
		return fn(tx)
	})
}

func verifySiteBelongsToNetwork(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext) error {
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM site WHERE entity_id=$1::bigint AND network_id=$2::bigint
	)`, tenant.SiteID, tenant.NetworkID).Scan(&exists); err != nil {
		return fmt.Errorf("verify Site ownership: %w", err)
	}
	if !exists {
		return ErrSiteOutsideNetwork
	}
	return nil
}

func scopeSiteID(tenant tenancy.TenantContext) any {
	if tenant.Scope == "site" {
		return tenant.SiteID
	}
	return nil
}

func (s *Service) DashboardSummary(ctx context.Context, tenant tenancy.TenantContext) (DashboardSummaryDTO, error) {
	result := DashboardSummaryDTO{NetworkID: tenant.NetworkID, SiteID: tenant.SiteID, Scope: tenant.Scope}
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		siteFilter := scopeSiteID(tenant)
		query := `SELECT
			(SELECT COUNT(*) FROM site s WHERE s.network_id=$1::bigint AND ($2::bigint IS NULL OR s.entity_id=$2::bigint)),
			(SELECT COUNT(*) FROM membership m WHERE m.network_id=$1::bigint AND m.status='active'),
			(SELECT COUNT(*) FROM post p WHERE p.network_id=$1::bigint AND ($2::bigint IS NULL OR p.site_id=$2::bigint)),
			(SELECT COUNT(*) FROM post p WHERE p.network_id=$1::bigint AND ($2::bigint IS NULL OR p.site_id=$2::bigint) AND p.status='published'),
			(SELECT COUNT(*) FROM content_comment c WHERE c.network_id=$1::bigint AND ($2::bigint IS NULL OR c.site_id=$2::bigint) AND c.status='pending'),
			(SELECT COUNT(*) FROM module_installation mi WHERE mi.network_id=$1::bigint AND ($2::bigint IS NULL OR mi.site_id=$2::bigint) AND mi.status='enabled'),
			(SELECT MAX(a.created_at) FROM audit_log a WHERE a.network_id=$1::bigint AND ($2::bigint IS NULL OR a.site_id=$2::bigint))`
		if err := tx.QueryRow(ctx, query, tenant.NetworkID, siteFilter).Scan(
			&result.SiteCount, &result.ActiveMemberCount, &result.ContentCount,
			&result.PublishedCount, &result.PendingCommentCount,
			&result.EnabledModuleCount, &result.LastAuditAt,
		); err != nil {
			return fmt.Errorf("load admin dashboard summary: %w", err)
		}
		return nil
	})
	return result, err
}

func (s *Service) ListSites(ctx context.Context, tenant tenancy.TenantContext, input ListInput) (SitePageDTO, error) {
	page := normalizePage(input)
	result := SitePageDTO{Items: []SiteDTO{}, Page: PageInfoDTO{Limit: page.Limit, Offset: page.Offset}}
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		siteFilter := scopeSiteID(tenant)
		rows, err := tx.Query(ctx, `SELECT s.entity_id::text, s.network_id::text, s.name, s.slug, s.status,
			s.default_locale, COALESCE(d.hostname,''), s.created_at, s.updated_at, COUNT(*) OVER()
			FROM site s
			LEFT JOIN site_domain d ON d.site_id=s.entity_id AND d.network_id=s.network_id AND d.is_primary
			WHERE s.network_id=$1::bigint AND ($2::bigint IS NULL OR s.entity_id=$2::bigint)
			ORDER BY s.name, s.entity_id LIMIT $3 OFFSET $4`, tenant.NetworkID, siteFilter, page.Limit, page.Offset)
		if err != nil {
			return fmt.Errorf("list Sites: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var item SiteDTO
			if err := rows.Scan(&item.ID, &item.NetworkID, &item.Name, &item.Slug, &item.Status,
				&item.DefaultLocale, &item.PrimaryHostname, &item.CreatedAt, &item.UpdatedAt, &result.Page.Total); err != nil {
				return fmt.Errorf("scan Site: %w", err)
			}
			result.Items = append(result.Items, item)
		}
		return rows.Err()
	})
	return result, err
}

func (s *Service) ListContent(ctx context.Context, tenant tenancy.TenantContext, filter ContentFilter) (ContentPageDTO, error) {
	page := normalizePage(filter.ListInput)
	result := ContentPageDTO{Items: []ContentDTO{}, Page: PageInfoDTO{Limit: page.Limit, Offset: page.Offset}}
	status := strings.TrimSpace(filter.Status)
	typeKey := strings.TrimSpace(filter.TypeKey)
	search := strings.TrimSpace(filter.Search)
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT p.entity_id::text, p.network_id::text, p.site_id::text,
			p.type_def_id::text, td.type_key, p.title, p.slug, COALESCE(p.body_markdown,''),
			p.status, p.published_at, (SELECT COUNT(*) FROM post_revision pr WHERE pr.post_entity_id=p.entity_id),
			p.created_at, p.updated_at, COUNT(*) OVER()
			FROM post p JOIN type_def td ON td.id=p.type_def_id AND td.network_id=p.network_id
			WHERE p.network_id=$1::bigint AND p.site_id=$2::bigint
			  AND ($3='' OR p.status=$3) AND ($4='' OR td.type_key=$4)
			  AND ($5='' OR p.title ILIKE '%%' || $5 || '%%' OR p.slug ILIKE '%%' || $5 || '%%')
			ORDER BY p.updated_at DESC, p.entity_id DESC LIMIT $6 OFFSET $7`,
			tenant.NetworkID, tenant.SiteID, status, typeKey, search, page.Limit, page.Offset)
		if err != nil {
			return fmt.Errorf("list CMS content: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var item ContentDTO
			if err := rows.Scan(&item.ID, &item.NetworkID, &item.SiteID, &item.TypeDefID,
				&item.TypeKey, &item.Title, &item.Slug, &item.BodyMarkdown, &item.Status,
				&item.PublishedAt, &item.RevisionCount, &item.CreatedAt, &item.UpdatedAt,
				&result.Page.Total); err != nil {
				return fmt.Errorf("scan CMS content: %w", err)
			}
			result.Items = append(result.Items, item)
		}
		return rows.Err()
	})
	return result, err
}

func (s *Service) CreateContent(ctx context.Context, tenant tenancy.TenantContext, input CreateContentInput) (ContentDTO, error) {
	if err := ValidateCreateContent(input); err != nil {
		return ContentDTO{}, err
	}
	input.Title = strings.TrimSpace(input.Title)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	var result ContentDTO
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		var typeKey string
		if err := tx.QueryRow(ctx, `SELECT type_key FROM type_def
			WHERE id=$1::bigint AND network_id=$2::bigint AND target_kind='post' AND status='active'`,
			input.TypeDefID, tenant.NetworkID).Scan(&typeKey); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return fmt.Errorf("%w: type_def_id is unavailable in Network", ErrInvalidInput)
			}
			return fmt.Errorf("validate content type: %w", err)
		}
		var duplicate bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM post WHERE network_id=$1::bigint AND site_id=$2::bigint AND slug=$3 AND status<>'trash')`,
			tenant.NetworkID, tenant.SiteID, input.Slug).Scan(&duplicate); err != nil {
			return fmt.Errorf("check content slug: %w", err)
		}
		if duplicate {
			return fmt.Errorf("%w: slug is already in use on this Site", ErrInvalidInput)
		}
		var postID string
		if err := tx.QueryRow(ctx, `INSERT INTO entity (network_id,kind,status)
			VALUES ($1::bigint,'post','active') RETURNING id::text`, tenant.NetworkID).Scan(&postID); err != nil {
			return fmt.Errorf("create content entity: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO post
			(entity_id,network_id,site_id,type_def_id,title,slug,body_markdown,status)
			VALUES ($1::bigint,$2::bigint,$3::bigint,$4::bigint,$5,$6,$7,'draft')`,
			postID, tenant.NetworkID, tenant.SiteID, input.TypeDefID, input.Title, input.Slug, input.BodyMarkdown); err != nil {
			return fmt.Errorf("create CMS content: %w", err)
		}
		if err := insertRevision(ctx, tx, tenant, postID, 1, input.Title, input.Slug, input.BodyMarkdown, "draft"); err != nil {
			return err
		}
		after := map[string]any{"id": postID, "title": input.Title, "slug": input.Slug, "status": "draft", "type_key": typeKey}
		if err := writeAudit(ctx, tx, tenant, input.CorrelationID, "cms.content.created", "post", postID, nil, after, tenant.SiteID); err != nil {
			return err
		}
		var err error
		result, err = loadContent(ctx, tx, tenant, postID)
		return err
	})
	return result, err
}

type contentSnapshot struct {
	Title        string
	Slug         string
	BodyMarkdown string
	Status       string
	PublishedAt  *time.Time
	UpdatedAt    time.Time
}

func lockContent(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, postID string) (contentSnapshot, error) {
	var item contentSnapshot
	err := tx.QueryRow(ctx, `SELECT title,slug,COALESCE(body_markdown,''),status,published_at,updated_at
		FROM post WHERE entity_id=$1::bigint AND network_id=$2::bigint AND site_id=$3::bigint FOR UPDATE`,
		postID, tenant.NetworkID, tenant.SiteID).Scan(&item.Title, &item.Slug, &item.BodyMarkdown, &item.Status, &item.PublishedAt, &item.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return contentSnapshot{}, ErrContentNotFound
	}
	if err != nil {
		return contentSnapshot{}, fmt.Errorf("lock CMS content: %w", err)
	}
	return item, nil
}

func (s *Service) UpdateContentStatus(ctx context.Context, tenant tenancy.TenantContext, postID string, input UpdateContentStatusInput) (ContentDTO, error) {
	var result ContentDTO
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		before, err := lockContent(ctx, tx, tenant, postID)
		if err != nil {
			return err
		}
		if input.ExpectedUpdatedAt != nil && !before.UpdatedAt.Equal(*input.ExpectedUpdatedAt) {
			return ErrConcurrentUpdate
		}
		now := s.now()
		if err := ValidateContentTransition(before.Status, input.Status, input.PublishAt, now); err != nil {
			return err
		}
		publishedAt := before.PublishedAt
		switch input.Status {
		case "published":
			if input.PublishAt != nil {
				publishedAt = input.PublishAt
			} else if publishedAt == nil {
				publishedAt = &now
			}
		case "scheduled":
			publishedAt = input.PublishAt
		case "draft", "pending_review":
			publishedAt = nil
		}
		if _, err := tx.Exec(ctx, `UPDATE post SET status=$1,published_at=$2,updated_at=NOW()
			WHERE entity_id=$3::bigint AND network_id=$4::bigint AND site_id=$5::bigint`,
			input.Status, publishedAt, postID, tenant.NetworkID, tenant.SiteID); err != nil {
			return fmt.Errorf("update content status: %w", err)
		}
		revisionNo, err := nextRevisionNo(ctx, tx, postID)
		if err != nil {
			return err
		}
		if err := insertRevision(ctx, tx, tenant, postID, revisionNo, before.Title, before.Slug, before.BodyMarkdown, input.Status); err != nil {
			return err
		}
		after := map[string]any{"status": input.Status, "published_at": publishedAt, "revision_no": revisionNo}
		if err := writeAudit(ctx, tx, tenant, input.CorrelationID, "cms.content.status_changed", "post", postID, before, after, tenant.SiteID); err != nil {
			return err
		}
		result, err = loadContent(ctx, tx, tenant, postID)
		return err
	})
	return result, err
}

func (s *Service) RestoreRevision(ctx context.Context, tenant tenancy.TenantContext, postID, revisionID string, input RestoreRevisionInput) (ContentDTO, error) {
	var result ContentDTO
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		before, err := lockContent(ctx, tx, tenant, postID)
		if err != nil {
			return err
		}
		if input.ExpectedUpdatedAt != nil && !before.UpdatedAt.Equal(*input.ExpectedUpdatedAt) {
			return ErrConcurrentUpdate
		}
		var title, slug, body string
		var restoredRevisionNo int
		err = tx.QueryRow(ctx, `SELECT title,slug,COALESCE(body_markdown,''),revision_no
			FROM post_revision WHERE id=$1::bigint AND post_entity_id=$2::bigint
			AND network_id=$3::bigint AND site_id=$4::bigint`,
			revisionID, postID, tenant.NetworkID, tenant.SiteID).Scan(&title, &slug, &body, &restoredRevisionNo)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrRevisionNotFound
		}
		if err != nil {
			return fmt.Errorf("load content revision: %w", err)
		}
		var slugConflict bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(
			SELECT 1 FROM post WHERE network_id=$1::bigint AND site_id=$2::bigint
			AND slug=$3 AND entity_id<>$4::bigint AND status<>'trash'
		)`, tenant.NetworkID, tenant.SiteID, slug, postID).Scan(&slugConflict); err != nil {
			return fmt.Errorf("check restored content slug: %w", err)
		}
		if slugConflict {
			return fmt.Errorf("%w: restored slug is already in use on this Site", ErrInvalidInput)
		}
		if _, err := tx.Exec(ctx, `UPDATE post SET title=$1,slug=$2,body_markdown=$3,status='draft',published_at=NULL,updated_at=NOW()
			WHERE entity_id=$4::bigint AND network_id=$5::bigint AND site_id=$6::bigint`,
			title, slug, body, postID, tenant.NetworkID, tenant.SiteID); err != nil {
			return fmt.Errorf("restore content revision: %w", err)
		}
		revisionNo, err := nextRevisionNo(ctx, tx, postID)
		if err != nil {
			return err
		}
		if err := insertRevision(ctx, tx, tenant, postID, revisionNo, title, slug, body, "draft"); err != nil {
			return err
		}
		after := map[string]any{"restored_revision_id": revisionID, "restored_revision_no": restoredRevisionNo, "new_revision_no": revisionNo, "status": "draft"}
		if err := writeAudit(ctx, tx, tenant, input.CorrelationID, "cms.content.revision_restored", "post", postID, before, after, tenant.SiteID); err != nil {
			return err
		}
		result, err = loadContent(ctx, tx, tenant, postID)
		return err
	})
	return result, err
}

func nextRevisionNo(ctx context.Context, tx pgx.Tx, postID string) (int, error) {
	var value int
	if err := tx.QueryRow(ctx, `SELECT COALESCE(MAX(revision_no),0)+1 FROM post_revision WHERE post_entity_id=$1::bigint`, postID).Scan(&value); err != nil {
		return 0, fmt.Errorf("allocate content revision: %w", err)
	}
	return value, nil
}

func insertRevision(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, postID string, revisionNo int, title, slug, body, status string) error {
	_, err := tx.Exec(ctx, `INSERT INTO post_revision
		(network_id,site_id,post_entity_id,revision_no,title,slug,body_markdown,status,created_by_account_id)
		VALUES ($1::bigint,$2::bigint,$3::bigint,$4,$5,$6,$7,$8,NULLIF($9,'')::bigint)`,
		tenant.NetworkID, tenant.SiteID, postID, revisionNo, title, slug, body, status, tenant.AccountID)
	if err != nil {
		return fmt.Errorf("create content revision: %w", err)
	}
	return nil
}

func loadContent(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, postID string) (ContentDTO, error) {
	var item ContentDTO
	err := tx.QueryRow(ctx, `SELECT p.entity_id::text,p.network_id::text,p.site_id::text,p.type_def_id::text,
		td.type_key,p.title,p.slug,COALESCE(p.body_markdown,''),p.status,p.published_at,
		(SELECT COUNT(*) FROM post_revision pr WHERE pr.post_entity_id=p.entity_id),p.created_at,p.updated_at
		FROM post p JOIN type_def td ON td.id=p.type_def_id AND td.network_id=p.network_id
		WHERE p.entity_id=$1::bigint AND p.network_id=$2::bigint AND p.site_id=$3::bigint`,
		postID, tenant.NetworkID, tenant.SiteID).Scan(&item.ID, &item.NetworkID, &item.SiteID,
		&item.TypeDefID, &item.TypeKey, &item.Title, &item.Slug, &item.BodyMarkdown, &item.Status,
		&item.PublishedAt, &item.RevisionCount, &item.CreatedAt, &item.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return ContentDTO{}, ErrContentNotFound
	}
	if err != nil {
		return ContentDTO{}, fmt.Errorf("load CMS content: %w", err)
	}
	return item, nil
}

func (s *Service) ListModuleCatalogue(ctx context.Context, tenant tenancy.TenantContext) ([]ModuleDTO, error) {
	items := []ModuleDTO{}
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		var siteID any
		switch tenant.Scope {
		case "site":
			siteID = tenant.SiteID
		case "network", "platform":
			siteID = nil
		default:
			return ErrInvalidScope
		}
		rows, err := tx.Query(ctx, `SELECT mc.id::text,mc.module_key,mc.name,mc.version,mc.manifest_json,
			mc.status,COALESCE(mi.id::text,''),COALESCE(mi.status,''),mi.installed_at
			FROM module_catalog mc LEFT JOIN module_installation mi
			ON mi.module_id=mc.id AND mi.network_id=$1::bigint
			AND mi.site_id IS NOT DISTINCT FROM $2::bigint AND $3<>'platform'
			WHERE mc.status='approved' ORDER BY mc.name,mc.version DESC`, tenant.NetworkID, siteID, tenant.Scope)
		if err != nil {
			return fmt.Errorf("list approved modules: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var item ModuleDTO
			var manifest []byte
			if err := rows.Scan(&item.ID, &item.Key, &item.Name, &item.Version, &manifest,
				&item.CatalogStatus, &item.InstallationID, &item.InstallStatus, &item.InstalledAt); err != nil {
				return fmt.Errorf("scan approved module: %w", err)
			}
			item.Manifest = manifest
			items = append(items, item)
		}
		return rows.Err()
	})
	return items, err
}

func (s *Service) InstallModule(ctx context.Context, tenant tenancy.TenantContext, moduleID string, input ModuleMutationInput) (ModuleDTO, error) {
	config, err := validateModuleConfig(input.Config)
	if err != nil {
		return ModuleDTO{}, err
	}
	var result ModuleDTO
	err = s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		siteID, err := moduleTargetSiteID(tenant)
		if err != nil {
			return err
		}
		var module ModuleDTO
		var manifest []byte
		if err := tx.QueryRow(ctx, `SELECT id::text,module_key,name,version,manifest_json,status
			FROM module_catalog WHERE id=$1::bigint AND status='approved'`, moduleID).Scan(
			&module.ID, &module.Key, &module.Name, &module.Version, &manifest, &module.CatalogStatus); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrModuleNotFound
			}
			return fmt.Errorf("load approved module: %w", err)
		}
		module.Manifest = manifest
		var installationID string
		err = tx.QueryRow(ctx, `INSERT INTO module_installation
			(network_id,site_id,module_id,status,config_json,installed_by_account_id)
			VALUES ($1::bigint,$2::bigint,$3::bigint,'disabled',$4::jsonb,NULLIF($5,'')::bigint)
			ON CONFLICT (network_id,site_id,module_id) DO NOTHING RETURNING id::text`,
			tenant.NetworkID, siteID, moduleID, string(config), tenant.AccountID).Scan(&installationID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrModuleInstalled
		}
		if err != nil {
			return fmt.Errorf("install approved module: %w", err)
		}
		module.InstallationID = installationID
		module.InstallStatus = "disabled"
		now := s.now()
		module.InstalledAt = &now
		after := map[string]any{"module_id": moduleID, "module_key": module.Key, "status": "disabled", "site_id": siteID}
		if err := writeAudit(ctx, tx, tenant, input.CorrelationID, "module.installed", "module_installation", installationID, nil, after, siteID); err != nil {
			return err
		}
		result = module
		return nil
	})
	return result, err
}

type moduleManifest struct {
	Dependencies []string `json:"dependencies"`
}

func (s *Service) EnableModule(ctx context.Context, tenant tenancy.TenantContext, installationID string, input ModuleMutationInput) (ModuleDTO, error) {
	return s.setModuleState(ctx, tenant, installationID, "enabled", input)
}

func (s *Service) DisableModule(ctx context.Context, tenant tenancy.TenantContext, installationID string, input ModuleMutationInput) (ModuleDTO, error) {
	return s.setModuleState(ctx, tenant, installationID, "disabled", input)
}

func (s *Service) setModuleState(ctx context.Context, tenant tenancy.TenantContext, installationID, target string, input ModuleMutationInput) (ModuleDTO, error) {
	var result ModuleDTO
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		siteID, err := moduleTargetSiteID(tenant)
		if err != nil {
			return err
		}
		var item ModuleDTO
		var manifest []byte
		err = tx.QueryRow(ctx, `SELECT mc.id::text,mc.module_key,mc.name,mc.version,mc.manifest_json,mc.status,
			mi.id::text,mi.status,mi.installed_at
			FROM module_installation mi JOIN module_catalog mc ON mc.id=mi.module_id
			WHERE mi.id=$1::bigint AND mi.network_id=$2::bigint
			AND mi.site_id IS NOT DISTINCT FROM $3::bigint FOR UPDATE`, installationID, tenant.NetworkID, siteID).Scan(
			&item.ID, &item.Key, &item.Name, &item.Version, &manifest, &item.CatalogStatus,
			&item.InstallationID, &item.InstallStatus, &item.InstalledAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrModuleNotInstalled
		}
		if err != nil {
			return fmt.Errorf("lock module installation: %w", err)
		}
		item.Manifest = manifest
		if item.CatalogStatus != "approved" {
			return ErrModuleNotFound
		}
		if err := ValidateModuleTransition(item.InstallStatus, target); err != nil {
			return err
		}
		if target == "enabled" {
			var parsed moduleManifest
			if err := json.Unmarshal(manifest, &parsed); err != nil {
				return fmt.Errorf("%w: approved module manifest is invalid", ErrInvalidInput)
			}
			for _, dependency := range parsed.Dependencies {
				var dependencyReady bool
				if err := tx.QueryRow(ctx, `SELECT EXISTS(
					SELECT 1 FROM module_installation dep
					JOIN module_catalog catalog ON catalog.id=dep.module_id
					WHERE dep.network_id=$1::bigint AND dep.site_id IS NOT DISTINCT FROM $2::bigint
					AND catalog.module_key=$3 AND catalog.status='approved' AND dep.status='enabled'
				)`, tenant.NetworkID, siteID, dependency).Scan(&dependencyReady); err != nil {
					return fmt.Errorf("check module dependency: %w", err)
				}
				if !dependencyReady {
					return fmt.Errorf("%w: dependency %q is not enabled in this scope", ErrInvalidTransition, dependency)
				}
			}
		}
		command, err := tx.Exec(ctx, `UPDATE module_installation SET status=$1,updated_at=NOW()
			WHERE id=$2::bigint AND network_id=$3::bigint AND site_id IS NOT DISTINCT FROM $4::bigint AND status=$5`,
			target, installationID, tenant.NetworkID, siteID, item.InstallStatus)
		if err != nil {
			return fmt.Errorf("update module state: %w", err)
		}
		if command.RowsAffected() != 1 {
			return ErrConcurrentUpdate
		}
		before := map[string]any{"status": item.InstallStatus}
		item.InstallStatus = target
		after := map[string]any{"status": target, "module_key": item.Key, "site_id": siteID}
		if err := writeAudit(ctx, tx, tenant, input.CorrelationID, "module."+target, "module_installation", installationID, before, after, siteID); err != nil {
			return err
		}
		result = item
		return nil
	})
	return result, err
}

func (s *Service) ListAudit(ctx context.Context, tenant tenancy.TenantContext, filter AuditFilter) (AuditPageDTO, error) {
	page := normalizePage(filter.ListInput)
	result := AuditPageDTO{Items: []AuditDTO{}, Page: PageInfoDTO{Limit: page.Limit, Offset: page.Offset}}
	action := strings.TrimSpace(filter.ActionKey)
	subject := strings.TrimSpace(filter.SubjectType)
	err := s.inTenantTx(ctx, tenant, func(tx pgx.Tx) error {
		siteID := scopeSiteID(tenant)
		rows, err := tx.Query(ctx, `SELECT id::text,network_id::text,COALESCE(site_id::text,''),
			COALESCE(actor_account_id::text,''),action_key,subject_type,COALESCE(subject_id,''),
			correlation_id,before_json,after_json,created_at,COUNT(*) OVER()
			FROM audit_log WHERE network_id=$1::bigint AND ($2::bigint IS NULL OR site_id=$2::bigint)
			AND ($3='' OR action_key=$3) AND ($4='' OR subject_type=$4)
			ORDER BY created_at DESC,id DESC LIMIT $5 OFFSET $6`,
			tenant.NetworkID, siteID, action, subject, page.Limit, page.Offset)
		if err != nil {
			return fmt.Errorf("list audit records: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var item AuditDTO
			var before, after []byte
			if err := rows.Scan(&item.ID, &item.NetworkID, &item.SiteID, &item.ActorAccountID,
				&item.ActionKey, &item.SubjectType, &item.SubjectID, &item.CorrelationID,
				&before, &after, &item.CreatedAt, &result.Page.Total); err != nil {
				return fmt.Errorf("scan audit record: %w", err)
			}
			item.Before = before
			item.After = after
			result.Items = append(result.Items, item)
		}
		return rows.Err()
	})
	return result, err
}

func writeAudit(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, correlationID, action, subjectType, subjectID string, before, after any, siteID any) error {
	correlationID = strings.TrimSpace(correlationID)
	if correlationID == "" {
		correlationID = "admin.service"
	}
	beforeJSON, err := json.Marshal(before)
	if err != nil {
		return fmt.Errorf("encode audit before state: %w", err)
	}
	afterJSON, err := json.Marshal(after)
	if err != nil {
		return fmt.Errorf("encode audit after state: %w", err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO audit_log
		(network_id,site_id,actor_account_id,action_key,subject_type,subject_id,correlation_id,before_json,after_json)
		VALUES ($1::bigint,$2::bigint,NULLIF($3,'')::bigint,$4,$5,$6,$7,$8::jsonb,$9::jsonb)`,
		tenant.NetworkID, siteID, tenant.AccountID, action, subjectType, subjectID, correlationID,
		nullableAuditJSON(beforeJSON, before), nullableAuditJSON(afterJSON, after))
	if err != nil {
		return fmt.Errorf("write admin audit: %w", err)
	}
	return nil
}

func nullableAuditJSON(value []byte, original any) any {
	if original == nil {
		return nil
	}
	return string(value)
}

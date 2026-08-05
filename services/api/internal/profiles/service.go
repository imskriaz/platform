package profiles

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

// GetResolvedSchema returns the Platform base with the active Network extension
// applied. A Site is deliberately only an output/rendering context here.
func (s *Service) GetResolvedSchema(ctx context.Context, tenant tenancy.TenantContext) (ResolvedSchemaDTO, error) {
	var result ResolvedSchemaDTO
	err := tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		platform, err := loadPlatformSchema(ctx, tx)
		if err != nil {
			return err
		}
		network, err := loadNetworkSchema(ctx, tx, tenant.NetworkID, "active")
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var policies []FieldPolicyDTO
		var completion []CompletionRuleDTO
		if network != nil {
			policies, completion, err = loadRules(ctx, tx, network.BindingID)
			if err != nil {
				return err
			}
		}
		result, err = ResolveSchema(platform, network, policies, completion, tenant.SiteID)
		if result.NetworkID == "" {
			result.NetworkID = tenant.NetworkID
		}
		return err
	})
	return result, err
}

func (s *Service) GetNetworkDraft(ctx context.Context, tenant tenancy.TenantContext) (NetworkDraftDTO, error) {
	if err := requireNetworkMutationScope(tenant); err != nil {
		return NetworkDraftDTO{}, err
	}
	var result NetworkDraftDTO
	err := tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		draft, err := loadNetworkSchema(ctx, tx, tenant.NetworkID, "draft")
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrDraftNotFound
		}
		if err != nil {
			return err
		}
		policies, completion, err := loadRules(ctx, tx, draft.BindingID)
		if err != nil {
			return err
		}
		result = NetworkDraftDTO{Schema: *draft, Policies: policies, CompletionRules: completion}
		return nil
	})
	return result, err
}

func (s *Service) PreviewNetworkDraft(ctx context.Context, tenant tenancy.TenantContext) (ResolvedSchemaDTO, error) {
	if err := requireNetworkMutationScope(tenant); err != nil {
		return ResolvedSchemaDTO{}, err
	}
	var result ResolvedSchemaDTO
	err := tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		platform, err := loadPlatformSchema(ctx, tx)
		if err != nil {
			return err
		}
		draft, err := loadNetworkSchema(ctx, tx, tenant.NetworkID, "draft")
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrDraftNotFound
		}
		if err != nil {
			return err
		}
		policies, completion, err := loadRules(ctx, tx, draft.BindingID)
		if err != nil {
			return err
		}
		preview := *draft
		preview.Status = "active"
		result, err = ResolveSchema(platform, &preview, policies, completion, tenant.SiteID)
		return err
	})
	return result, err
}

func (s *Service) CreateNetworkDraft(ctx context.Context, tenant tenancy.TenantContext, input NetworkDraftInput) (NetworkDraftDTO, error) {
	if err := requireNetworkMutationScope(tenant); err != nil {
		return NetworkDraftDTO{}, err
	}
	var result NetworkDraftDTO
	err := tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		platform, err := loadPlatformSchema(ctx, tx)
		if err != nil {
			return err
		}
		if err := ValidateNetworkDraft(input, platform); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1::bigint)`, tenant.NetworkID); err != nil {
			return fmt.Errorf("lock Network profile drafts: %w", err)
		}
		var existing string
		if err := tx.QueryRow(ctx, `SELECT id::text FROM profile_schema_binding WHERE network_id = $1::bigint AND status = 'draft' LIMIT 1`, tenant.NetworkID).Scan(&existing); err == nil {
			return fmt.Errorf("%w: Network already has draft %s", ErrInvalidDraft, existing)
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("check existing Network draft: %w", err)
		}

		var schemaID, bindingID string
		var version int
		if err := tx.QueryRow(ctx, `SELECT COALESCE(MAX(version_no), 0) + 1 FROM schema_def WHERE network_id = $1::bigint AND schema_key = $2`, tenant.NetworkID, input.SchemaKey).Scan(&version); err != nil {
			return fmt.Errorf("allocate profile schema version: %w", err)
		}
		if err := tx.QueryRow(ctx, `INSERT INTO schema_def
			(network_id, schema_key, version_no, name, description, is_system, context, status, created_by_account_id)
			VALUES ($1::bigint, $2, $3, $4, $5, false, 'profile', 'draft', NULLIF($6, '')::bigint)
			RETURNING id::text`, tenant.NetworkID, input.SchemaKey, version, input.Name, input.Description, tenant.AccountID).Scan(&schemaID); err != nil {
			return fmt.Errorf("create Network profile schema: %w", err)
		}
		presentation, err := json.Marshal(databasePresentation(input.Presentation))
		if err != nil {
			return fmt.Errorf("encode profile presentation: %w", err)
		}
		if err := tx.QueryRow(ctx, `INSERT INTO profile_schema_binding
			(scope_type, network_id, schema_def_id, inherits_binding_id, status, presentation_json, created_by_account_id)
			VALUES ('network', $1::bigint, $2::bigint, $3::bigint, 'draft', $4::jsonb, NULLIF($5, '')::bigint)
			RETURNING id::text`, tenant.NetworkID, schemaID, platform.BindingID, string(presentation), tenant.AccountID).Scan(&bindingID); err != nil {
			return fmt.Errorf("create Network profile binding: %w", err)
		}
		if err := writeDraftContent(ctx, tx, tenant.NetworkID, schemaID, bindingID, platform, input); err != nil {
			return err
		}
		if err := writeAudit(ctx, tx, tenant, input.CorrelationID, "profile.network_draft.created", bindingID, nil, input); err != nil {
			return err
		}
		draft, err := loadSchemaByBinding(ctx, tx, bindingID)
		if err != nil {
			return err
		}
		policies, completion, err := loadRules(ctx, tx, bindingID)
		result = NetworkDraftDTO{Schema: draft, Policies: policies, CompletionRules: completion}
		return err
	})
	return result, err
}

func (s *Service) UpdateNetworkDraft(ctx context.Context, tenant tenancy.TenantContext, bindingID string, input NetworkDraftInput) (NetworkDraftDTO, error) {
	if err := requireNetworkMutationScope(tenant); err != nil {
		return NetworkDraftDTO{}, err
	}
	if strings.TrimSpace(bindingID) == "" {
		return NetworkDraftDTO{}, ErrDraftNotFound
	}
	var result NetworkDraftDTO
	err := tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		platform, err := loadPlatformSchema(ctx, tx)
		if err != nil {
			return err
		}
		if err := ValidateNetworkDraft(input, platform); err != nil {
			return err
		}
		draft, err := loadSchemaByBinding(ctx, tx, bindingID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrDraftNotFound
		}
		if err != nil {
			return err
		}
		if draft.NetworkID != tenant.NetworkID || draft.Scope != ScopeNetwork || draft.Status != "draft" {
			return ErrDraftNotFound
		}
		if input.ExpectedUpdatedAt != nil && !draft.UpdatedAt.Equal(*input.ExpectedUpdatedAt) {
			return ErrConcurrentUpdate
		}
		if input.SchemaKey != draft.SchemaKey {
			return fmt.Errorf("%w: schema_key cannot change after draft creation", ErrInvalidDraft)
		}
		before := draft
		presentation, _ := json.Marshal(databasePresentation(input.Presentation))
		command, err := tx.Exec(ctx, `UPDATE profile_schema_binding SET presentation_json = $2::jsonb, updated_at = NOW()
			WHERE id = $1::bigint AND network_id = $3::bigint AND status = 'draft'`, bindingID, string(presentation), tenant.NetworkID)
		if err != nil || command.RowsAffected() != 1 {
			if err != nil {
				return fmt.Errorf("update profile binding: %w", err)
			}
			return ErrConcurrentUpdate
		}
		if _, err := tx.Exec(ctx, `UPDATE schema_def SET name=$2, description=$3, updated_at=NOW() WHERE id=$1::bigint AND status='draft'`, draft.SchemaID, input.Name, input.Description); err != nil {
			return fmt.Errorf("update profile schema metadata: %w", err)
		}
		deleteStatements := []struct {
			query string
			arg   string
		}{
			{`DELETE FROM profile_completion_rule WHERE binding_id=$1::bigint`, bindingID},
			{`DELETE FROM profile_field_policy WHERE binding_id=$1::bigint`, bindingID},
			{`DELETE FROM profile_section_policy WHERE binding_id=$1::bigint`, bindingID},
			{`DELETE FROM field_def WHERE schema_def_id=$1::bigint`, draft.SchemaID},
			{`DELETE FROM profile_section_def WHERE schema_def_id=$1::bigint`, draft.SchemaID},
		}
		for _, statement := range deleteStatements {
			if _, err := tx.Exec(ctx, statement.query, statement.arg); err != nil {
				return fmt.Errorf("replace profile draft content: %w", err)
			}
		}
		if err := writeDraftContent(ctx, tx, tenant.NetworkID, draft.SchemaID, bindingID, platform, input); err != nil {
			return err
		}
		if err := writeAudit(ctx, tx, tenant, input.CorrelationID, "profile.network_draft.updated", bindingID, before, input); err != nil {
			return err
		}
		updated, err := loadSchemaByBinding(ctx, tx, bindingID)
		if err != nil {
			return err
		}
		policies, completion, err := loadRules(ctx, tx, bindingID)
		result = NetworkDraftDTO{Schema: updated, Policies: policies, CompletionRules: completion}
		return err
	})
	return result, err
}

func (s *Service) PublishNetworkDraft(ctx context.Context, tenant tenancy.TenantContext, bindingID, correlationID string) (ResolvedSchemaDTO, error) {
	if err := requireNetworkMutationScope(tenant); err != nil {
		return ResolvedSchemaDTO{}, err
	}
	var result ResolvedSchemaDTO
	err := tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		platform, err := loadPlatformSchema(ctx, tx)
		if err != nil {
			return err
		}
		draft, err := loadSchemaByBinding(ctx, tx, bindingID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrDraftNotFound
		}
		if err != nil {
			return err
		}
		if draft.Scope != ScopeNetwork || draft.NetworkID != tenant.NetworkID || draft.Status != "draft" {
			return ErrDraftNotFound
		}
		policies, completion, err := loadRules(ctx, tx, bindingID)
		if err != nil {
			return err
		}
		preview := draft
		preview.Status = "active"
		if _, err := ResolveSchema(platform, &preview, policies, completion, tenant.SiteID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE schema_def SET status='archived', updated_at=NOW()
			WHERE id IN (SELECT schema_def_id FROM profile_schema_binding WHERE network_id=$1::bigint AND status='active')`, tenant.NetworkID); err != nil {
			return fmt.Errorf("archive active Network profile schema: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE profile_schema_binding SET status='archived', updated_at=NOW() WHERE network_id=$1::bigint AND status='active'`, tenant.NetworkID); err != nil {
			return fmt.Errorf("archive active Network profile: %w", err)
		}
		publishedCommand, err := tx.Exec(ctx, `UPDATE profile_schema_binding SET status='active', published_at=NOW(), updated_at=NOW() WHERE id=$1::bigint AND network_id=$2::bigint AND status='draft'`, bindingID, tenant.NetworkID)
		if err != nil {
			return fmt.Errorf("publish Network profile binding: %w", err)
		}
		if publishedCommand.RowsAffected() != 1 {
			return ErrConcurrentUpdate
		}
		if _, err := tx.Exec(ctx, `UPDATE schema_def SET status='active', published_at=NOW(), updated_at=NOW() WHERE id=$1::bigint`, draft.SchemaID); err != nil {
			return fmt.Errorf("publish Network profile schema: %w", err)
		}
		if err := writeAudit(ctx, tx, tenant, correlationID, "profile.network_schema.published", bindingID, draft, preview); err != nil {
			return err
		}
		published, err := loadSchemaByBinding(ctx, tx, bindingID)
		if err != nil {
			return err
		}
		result, err = ResolveSchema(platform, &published, policies, completion, tenant.SiteID)
		return err
	})
	return result, err
}

func requireNetworkMutationScope(tenant tenancy.TenantContext) error {
	if tenant.Scope == string(ScopeSite) {
		return ErrSiteReadOnly
	}
	if tenant.Scope != string(ScopeNetwork) {
		return ErrNetworkScopeRequired
	}
	return nil
}

func loadPlatformSchema(ctx context.Context, tx pgx.Tx) (SchemaDTO, error) {
	var bindingID string
	err := tx.QueryRow(ctx, `SELECT id::text FROM profile_schema_binding WHERE scope_type='platform' AND status='active' LIMIT 1`).Scan(&bindingID)
	if errors.Is(err, pgx.ErrNoRows) {
		return SchemaDTO{}, ErrPlatformSchemaUnavailable
	}
	if err != nil {
		return SchemaDTO{}, fmt.Errorf("load active Platform profile binding: %w", err)
	}
	return loadSchemaByBinding(ctx, tx, bindingID)
}

func loadNetworkSchema(ctx context.Context, tx pgx.Tx, networkID, status string) (*SchemaDTO, error) {
	var bindingID string
	err := tx.QueryRow(ctx, `SELECT id::text FROM profile_schema_binding WHERE scope_type='network' AND network_id=$1::bigint AND status=$2 ORDER BY updated_at DESC LIMIT 1`, networkID, status).Scan(&bindingID)
	if err != nil {
		return nil, err
	}
	schema, err := loadSchemaByBinding(ctx, tx, bindingID)
	return &schema, err
}

func loadSchemaByBinding(ctx context.Context, tx pgx.Tx, bindingID string) (SchemaDTO, error) {
	var schema SchemaDTO
	var presentation []byte
	err := tx.QueryRow(ctx, `SELECT b.id::text, sd.id::text, b.scope_type, COALESCE(b.network_id::text,''),
		sd.schema_key, sd.name, COALESCE(sd.description,''), sd.version_no, b.status, sd.is_system,
		b.presentation_json, b.published_at, b.updated_at
		FROM profile_schema_binding b JOIN schema_def sd ON sd.id=b.schema_def_id WHERE b.id=$1::bigint`, bindingID).Scan(
		&schema.BindingID, &schema.SchemaID, &schema.Scope, &schema.NetworkID, &schema.SchemaKey, &schema.Name,
		&schema.Description, &schema.Version, &schema.Status, &schema.IsSystem, &presentation, &schema.PublishedAt, &schema.UpdatedAt)
	if err != nil {
		return SchemaDTO{}, err
	}
	if err := decodeJSON(presentation, &schema.Presentation); err != nil {
		return SchemaDTO{}, fmt.Errorf("decode profile presentation: %w", err)
	}
	if schema.Presentation.SectionOverrides == nil {
		schema.Presentation.SectionOverrides = map[string]SectionPresentationDTO{}
	}
	if schema.Scope == ScopeNetwork {
		policyRows, err := tx.Query(ctx, `SELECT s.section_key, p.label_override, p.description_override, p.sort_order_override, p.is_hidden
			FROM profile_section_policy p JOIN profile_section_def s ON s.id=p.section_def_id WHERE p.binding_id=$1::bigint`, bindingID)
		if err != nil {
			return SchemaDTO{}, fmt.Errorf("load profile section policies: %w", err)
		}
		for policyRows.Next() {
			var key string
			var override SectionPresentationDTO
			var hidden bool
			if err := policyRows.Scan(&key, &override.Label, &override.Description, &override.SortOrder, &hidden); err != nil {
				policyRows.Close()
				return SchemaDTO{}, fmt.Errorf("scan profile section policy: %w", err)
			}
			override.Hidden = &hidden
			schema.Presentation.SectionOverrides[key] = override
		}
		if err := policyRows.Err(); err != nil {
			policyRows.Close()
			return SchemaDTO{}, err
		}
		policyRows.Close()
	}

	rows, err := tx.Query(ctx, `SELECT id::text, section_key, label, COALESCE(description,''), COALESCE(icon_key,''), sort_order,
		is_system, allow_network_hide, allow_network_relabel, allow_network_reorder
		FROM profile_section_def WHERE schema_def_id=$1::bigint ORDER BY sort_order, id`, schema.SchemaID)
	if err != nil {
		return SchemaDTO{}, fmt.Errorf("load profile sections: %w", err)
	}
	for rows.Next() {
		var section SectionDTO
		if err := rows.Scan(&section.ID, &section.Key, &section.Label, &section.Description, &section.IconKey, &section.SortOrder,
			&section.IsSystem, &section.AllowNetworkHide, &section.AllowNetworkRelabel, &section.AllowNetworkReorder); err != nil {
			rows.Close()
			return SchemaDTO{}, fmt.Errorf("scan profile section: %w", err)
		}
		section.Origin = schema.Scope
		schema.Sections = append(schema.Sections, section)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return SchemaDTO{}, err
	}
	rows.Close()

	rows, err = tx.Query(ctx, `SELECT f.id::text, f.field_key, f.label, f.field_type, COALESCE(f.group_key, ps.section_key, ''), COALESCE(f.help_text,''), f.sort_order,
		f.is_required, f.is_unique, f.is_searchable, f.is_repeatable, f.is_filterable, f.is_sensitive, f.is_member_editable,
		f.default_visibility, f.validation_json, f.options_json
		FROM field_def f LEFT JOIN profile_section_def ps ON ps.id=f.profile_section_id
		WHERE f.schema_def_id=$1::bigint ORDER BY f.sort_order, f.id`, schema.SchemaID)
	if err != nil {
		return SchemaDTO{}, fmt.Errorf("load profile fields: %w", err)
	}
	for rows.Next() {
		var field FieldDTO
		var validation, options []byte
		if err := rows.Scan(&field.ID, &field.Key, &field.Label, &field.Type, &field.GroupKey, &field.HelpText, &field.SortOrder,
			&field.IsRequired, &field.IsUnique, &field.IsSearchable, &field.IsRepeatable, &field.IsFilterable, &field.IsSensitive,
			&field.IsMemberEditable, &field.DefaultVisibility, &validation, &options); err != nil {
			rows.Close()
			return SchemaDTO{}, fmt.Errorf("scan profile field: %w", err)
		}
		if err := decodeJSON(validation, &field.Validation); err != nil {
			return SchemaDTO{}, err
		}
		if err := decodeJSON(options, &field.Options); err != nil {
			return SchemaDTO{}, err
		}
		field.Origin = schema.Scope
		field.Protected = schema.Scope == ScopePlatform
		schema.Fields = append(schema.Fields, field)
	}
	if err := rows.Err(); err != nil {
		return SchemaDTO{}, err
	}
	return schema, nil
}

func loadRules(ctx context.Context, tx pgx.Tx, bindingID string) ([]FieldPolicyDTO, []CompletionRuleDTO, error) {
	rows, err := tx.Query(ctx, `SELECT p.field_def_id::text, f.field_key, p.label_override, p.help_text_override,
		p.sort_order_override, p.is_hidden, p.is_required_override, p.is_member_editable_override,
		COALESCE((
			SELECT array_agg(option.visibility ORDER BY option.sort_order)
			FROM profile_field_visibility_option AS option
			WHERE option.policy_id = p.id
		), ARRAY[]::varchar[]), p.default_visibility, p.is_locked
		FROM profile_field_policy p JOIN field_def f ON f.id=p.field_def_id WHERE p.binding_id=$1::bigint`, bindingID)
	if err != nil {
		return nil, nil, fmt.Errorf("load profile policies: %w", err)
	}
	var policies []FieldPolicyDTO
	for rows.Next() {
		var policy FieldPolicyDTO
		var allowed []string
		if err := rows.Scan(&policy.FieldID, &policy.FieldKey, &policy.LabelOverride, &policy.HelpTextOverride,
			&policy.SortOrderOverride, &policy.Hidden, &policy.RequiredOverride, &policy.MemberEditableOverride,
			&allowed, &policy.DefaultVisibility, &policy.Locked); err != nil {
			rows.Close()
			return nil, nil, err
		}
		policy.AllowedVisibility = make([]Visibility, len(allowed))
		for index, visibility := range allowed {
			policy.AllowedVisibility[index] = Visibility(visibility)
		}
		policies = append(policies, policy)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, nil, err
	}
	rows.Close()

	rows, err = tx.Query(ctx, `SELECT r.field_def_id::text, f.field_key, r.weight, r.is_required
		FROM profile_completion_rule r JOIN field_def f ON f.id=r.field_def_id WHERE r.binding_id=$1::bigint`, bindingID)
	if err != nil {
		return nil, nil, fmt.Errorf("load profile completion rules: %w", err)
	}
	var completion []CompletionRuleDTO
	for rows.Next() {
		var rule CompletionRuleDTO
		if err := rows.Scan(&rule.FieldID, &rule.FieldKey, &rule.Weight, &rule.Required); err != nil {
			rows.Close()
			return nil, nil, err
		}
		completion = append(completion, rule)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, nil, err
	}
	rows.Close()
	return policies, completion, nil
}

func writeDraftContent(ctx context.Context, tx pgx.Tx, networkID, schemaID, bindingID string, platform SchemaDTO, input NetworkDraftInput) error {
	fieldIDs := make(map[string]string, len(platform.Fields)+len(input.Fields))
	sectionIDs := make(map[string]string, len(platform.Sections)+len(input.Sections))
	extensionSectionIDs := make(map[string]string, len(input.Sections))
	for _, field := range platform.Fields {
		fieldIDs[field.Key] = field.ID
	}
	for _, section := range platform.Sections {
		sectionIDs[section.Key] = section.ID
	}
	for _, section := range input.Sections {
		var sectionID string
		if err := tx.QueryRow(ctx, `INSERT INTO profile_section_def
			(schema_def_id, section_key, label, description, icon_key, sort_order, is_system, allow_network_hide, allow_network_relabel, allow_network_reorder)
			VALUES ($1::bigint,$2,$3,$4,$5,$6,false,true,true,true) RETURNING id::text`, schemaID, section.Key, section.Label, section.Description, section.IconKey, section.SortOrder).Scan(&sectionID); err != nil {
			return fmt.Errorf("insert Network profile section %q: %w", section.Key, err)
		}
		sectionIDs[section.Key] = sectionID
		extensionSectionIDs[section.Key] = sectionID
	}
	for key, override := range input.Presentation.SectionOverrides {
		if _, err := tx.Exec(ctx, `INSERT INTO profile_section_policy
			(network_id,binding_id,section_def_id,label_override,description_override,sort_order_override,is_hidden)
			VALUES ($1::bigint,$2::bigint,$3::bigint,$4,$5,$6,$7)`, networkID, bindingID, sectionIDs[key],
			override.Label, override.Description, override.SortOrder, override.Hidden != nil && *override.Hidden); err != nil {
			return fmt.Errorf("insert Network profile section policy for %q: %w", key, err)
		}
	}
	for _, field := range input.Fields {
		validation, _ := json.Marshal(field.Validation)
		options, _ := json.Marshal(field.Options)
		var profileSectionID any
		if sectionID, ok := extensionSectionIDs[field.GroupKey]; ok {
			profileSectionID = sectionID
		}
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO field_def
			(schema_def_id,field_key,label,field_type,group_key,profile_section_id,help_text,is_repeatable,is_filterable,is_sensitive,is_member_editable,
			default_visibility,validation_json,options_json,is_required,is_unique,is_searchable,sort_order)
			VALUES ($1::bigint,$2,$3,$4,$5,NULLIF($6,'')::bigint,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15,$16,$17,$18) RETURNING id::text`,
			schemaID, field.Key, field.Label, field.Type, field.GroupKey, profileSectionID, field.HelpText, field.IsRepeatable, field.IsFilterable,
			field.IsSensitive, field.IsMemberEditable, field.DefaultVisibility, string(validation), string(options), field.IsRequired,
			field.IsUnique, field.IsSearchable, field.SortOrder).Scan(&id); err != nil {
			return fmt.Errorf("insert Network profile field %q: %w", field.Key, err)
		}
		fieldIDs[field.Key] = id
	}
	for _, policy := range input.Policies {
		fieldID := fieldIDs[policy.FieldKey]
		allowedVisibility := policy.AllowedVisibility
		if len(allowedVisibility) == 0 {
			allowedVisibility = []Visibility{VisibilityPublic, VisibilityNetwork, VisibilityPrivate}
		}
		var policyID string
		if err := tx.QueryRow(ctx, `INSERT INTO profile_field_policy
			(network_id,binding_id,field_def_id,label_override,help_text_override,sort_order_override,is_hidden,is_required_override,
			is_member_editable_override,default_visibility,is_locked)
			VALUES ($1::bigint,$2::bigint,$3::bigint,$4,$5,$6,$7,$8,$9,$10,$11)
			RETURNING id::text`, networkID, bindingID, fieldID,
			policy.LabelOverride, policy.HelpTextOverride, policy.SortOrderOverride, policy.Hidden, policy.RequiredOverride,
			policy.MemberEditableOverride, policy.DefaultVisibility, policy.Locked).Scan(&policyID); err != nil {
			return fmt.Errorf("insert Network profile policy for %q: %w", policy.FieldKey, err)
		}
		for index, visibility := range allowedVisibility {
			if _, err := tx.Exec(ctx, `INSERT INTO profile_field_visibility_option (policy_id,network_id,visibility,sort_order)
				VALUES ($1::bigint,$2::bigint,$3,$4)`, policyID, networkID, visibility, index); err != nil {
				return fmt.Errorf("insert Network profile visibility %q for %q: %w", visibility, policy.FieldKey, err)
			}
		}
	}
	for _, rule := range input.CompletionRules {
		if _, err := tx.Exec(ctx, `INSERT INTO profile_completion_rule (network_id,binding_id,field_def_id,weight,is_required)
			VALUES ($1::bigint,$2::bigint,$3::bigint,$4,$5)`, networkID, bindingID, fieldIDs[rule.FieldKey], rule.Weight, rule.Required); err != nil {
			return fmt.Errorf("insert profile completion rule for %q: %w", rule.FieldKey, err)
		}
	}
	return nil
}

func writeAudit(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, correlationID, action, subjectID string, before, after any) error {
	if correlationID == "" {
		correlationID = "profiles.service"
	}
	beforeJSON, _ := json.Marshal(before)
	afterJSON, _ := json.Marshal(after)
	_, err := tx.Exec(ctx, `INSERT INTO audit_log
		(network_id,site_id,actor_account_id,action_key,subject_type,subject_id,correlation_id,before_json,after_json)
		VALUES ($1::bigint,NULLIF($2,'')::bigint,NULLIF($3,'')::bigint,$4,'profile_schema_binding',$5,$6,$7::jsonb,$8::jsonb)`,
		tenant.NetworkID, tenant.SiteID, tenant.AccountID, action, subjectID, correlationID, nullableJSON(beforeJSON, before), nullableJSON(afterJSON, after))
	if err != nil {
		return fmt.Errorf("write profile audit event: %w", err)
	}
	return nil
}

func nullableJSON(encoded []byte, value any) any {
	if value == nil {
		return nil
	}
	return string(encoded)
}

func decodeJSON(data []byte, target any) error {
	if len(data) == 0 || string(data) == "null" {
		return nil
	}
	return json.Unmarshal(data, target)
}

func databasePresentation(presentation PresentationDTO) PresentationDTO {
	presentation.SectionOverrides = nil
	return presentation
}

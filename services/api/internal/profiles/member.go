package profiles

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

var (
	ErrFieldReadOnly = errors.New("field is not member-editable")
	ErrInvalidValue  = errors.New("field value does not match its schema")
)

// Relational authorities mirrored by profile fields. These facts are never
// stored in the profile value tables.
const (
	fieldKeyDisplayName = "display_name"
	fieldKeyHeadline    = "headline"
)

var visibilityRank = map[Visibility]int{
	VisibilityPublic:  0,
	VisibilityNetwork: 1,
	VisibilityPrivate: 2,
}

type MemberProfileFieldDTO struct {
	Key               string       `json:"key"`
	Label             string       `json:"label"`
	Type              string       `json:"type"`
	SectionKey        string       `json:"section_key"`
	Origin            ScopeType    `json:"origin"`
	Required          bool         `json:"required"`
	Editable          bool         `json:"editable"`
	Visibility        Visibility   `json:"visibility"`
	AllowedVisibility []Visibility `json:"allowed_visibility"`
	Value             any          `json:"value"`
}

type MemberProfileDTO struct {
	AccountID   string                  `json:"account_id"`
	DisplayName string                  `json:"display_name"`
	Email       string                  `json:"email"`
	Username    string                  `json:"username,omitempty"`
	MemberSlug  string                  `json:"member_slug,omitempty"`
	Headline    string                  `json:"headline,omitempty"`
	NetworkID   string                  `json:"network_id"`
	Fields      []MemberProfileFieldDTO `json:"fields"`
}

type MemberProfileValueInput struct {
	FieldKey   string     `json:"field_key"`
	Value      any        `json:"value"`
	Visibility Visibility `json:"visibility,omitempty"`
}

type UpdateMemberProfileInput struct {
	Values        []MemberProfileValueInput `json:"values"`
	CorrelationID string                    `json:"-"`
}

func parseTenantIDs(tenant tenancy.TenantContext) (networkID, siteID, accountID int64, err error) {
	if _, scanErr := fmt.Sscanf(tenant.NetworkID, "%d", &networkID); scanErr != nil || networkID < 1 {
		return 0, 0, 0, fmt.Errorf("invalid Network context")
	}
	if _, scanErr := fmt.Sscanf(tenant.SiteID, "%d", &siteID); scanErr != nil || siteID < 1 {
		return 0, 0, 0, fmt.Errorf("invalid Site context")
	}
	if _, scanErr := fmt.Sscanf(tenant.AccountID, "%d", &accountID); scanErr != nil || accountID < 1 {
		return 0, 0, 0, fmt.Errorf("an authenticated account is required")
	}
	return networkID, siteID, accountID, nil
}

// GetMemberProfile resolves the active schema and overlays the member's
// stored values: Network projections first, person-owned facts as fallback.
func (s *Service) GetMemberProfile(ctx context.Context, tenant tenancy.TenantContext) (MemberProfileDTO, error) {
	resolved, err := s.GetResolvedSchema(ctx, tenant)
	if err != nil {
		return MemberProfileDTO{}, err
	}
	networkID, _, accountID, err := parseTenantIDs(tenant)
	if err != nil {
		return MemberProfileDTO{}, ErrInvalidValue
	}

	profile := MemberProfileDTO{AccountID: tenant.AccountID, NetworkID: tenant.NetworkID}
	err = tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		facts, err := q.GetMemberProfileFacts(ctx, dbgen.GetMemberProfileFactsParams{
			AccountID: accountID,
			NetworkID: networkID,
		})
		if err != nil {
			return fmt.Errorf("load member facts: %w", err)
		}
		profile.DisplayName = facts.DisplayName
		profile.Email = facts.Email
		profile.Username = facts.Username
		profile.MemberSlug = facts.MemberSlug
		profile.Headline = facts.Headline

		networkValues, err := q.ListMemberNetworkValues(ctx, dbgen.ListMemberNetworkValuesParams{
			NetworkID: networkID,
			AccountID: accountID,
		})
		if err != nil {
			return fmt.Errorf("load Network profile values: %w", err)
		}
		personValues, err := q.ListPersonValues(ctx, accountID)
		if err != nil {
			return fmt.Errorf("load person profile values: %w", err)
		}

		type storedValue struct {
			value      any
			visibility Visibility
		}
		byField := map[string]storedValue{}
		for _, row := range personValues {
			if value := rowValue(row.ValueString, row.ValueNumber, row.ValueBoolean, row.ValueTimestamp, row.ValueOpaque); value != nil {
				byField[row.FieldKey] = storedValue{value: value}
			}
		}
		for _, row := range networkValues {
			if value := rowValue(row.ValueString, row.ValueNumber, row.ValueBoolean, row.ValueTimestamp, row.ValueOpaque); value != nil {
				byField[row.FieldKey] = storedValue{value: value, visibility: Visibility(row.Visibility)}
			}
		}

		profile.Fields = make([]MemberProfileFieldDTO, 0, len(resolved.Fields))
		for _, field := range resolved.Fields {
			entry := MemberProfileFieldDTO{
				Key:               field.Key,
				Label:             field.Label,
				Type:              field.Type,
				SectionKey:        field.GroupKey,
				Origin:            field.Origin,
				Required:          field.IsRequired,
				Editable:          field.IsMemberEditable,
				Visibility:        field.DefaultVisibility,
				AllowedVisibility: field.AllowedVisibility,
			}
			switch field.Key {
			case fieldKeyDisplayName:
				entry.Value = facts.DisplayName
			case fieldKeyHeadline:
				entry.Value = facts.Headline
			default:
				if stored, ok := byField[field.Key]; ok {
					entry.Value = stored.value
					if stored.visibility != "" {
						entry.Visibility = stored.visibility
					}
				}
			}
			profile.Fields = append(profile.Fields, entry)
		}
		return nil
	})
	if err != nil {
		return MemberProfileDTO{}, err
	}
	return profile, nil
}

// UpdateMemberProfile validates every submitted field against the resolved
// schema and persists values to their authoritative homes: mirrored
// relational columns, person-owned facts, and the Network projection carrying
// the member's visibility choice.
func (s *Service) UpdateMemberProfile(ctx context.Context, tenant tenancy.TenantContext, input UpdateMemberProfileInput) (MemberProfileDTO, error) {
	resolved, err := s.GetResolvedSchema(ctx, tenant)
	if err != nil {
		return MemberProfileDTO{}, err
	}
	networkID, siteID, accountID, err := parseTenantIDs(tenant)
	if err != nil {
		return MemberProfileDTO{}, ErrInvalidValue
	}
	fields := make(map[string]FieldDTO, len(resolved.Fields))
	for _, field := range resolved.Fields {
		fields[field.Key] = field
	}

	type write struct {
		field   FieldDTO
		columns valueColumns
		clear   bool
		vis     Visibility
	}
	writes := make([]write, 0, len(input.Values))
	changedKeys := make([]string, 0, len(input.Values))
	for _, value := range input.Values {
		field, ok := fields[value.FieldKey]
		if !ok {
			return MemberProfileDTO{}, fmt.Errorf("%w: unknown profile field %q", ErrInvalidValue, value.FieldKey)
		}
		if !field.IsMemberEditable {
			return MemberProfileDTO{}, fmt.Errorf("%w: %s", ErrFieldReadOnly, field.Key)
		}
		entry := write{field: field, vis: field.DefaultVisibility}
		if value.Visibility != "" {
			if !containsVisibility(field.AllowedVisibility, value.Visibility) {
				return MemberProfileDTO{}, fmt.Errorf("%w: visibility %q is not allowed for %s", ErrInvalidValue, value.Visibility, field.Key)
			}
			if visibilityRank[value.Visibility] < visibilityRank[field.DefaultVisibility] {
				return MemberProfileDTO{}, fmt.Errorf("%w: %s cannot be made more public than its Network default", ErrInvalidValue, field.Key)
			}
			entry.vis = value.Visibility
		}
		if value.Value == nil || value.Value == "" {
			entry.clear = true
		} else {
			columns, err := mapValueColumns(field, value.Value)
			if err != nil {
				return MemberProfileDTO{}, err
			}
			entry.columns = columns
		}
		writes = append(writes, entry)
		changedKeys = append(changedKeys, field.Key)
	}

	err = tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		for _, entry := range writes {
			fieldID, err := parseFieldID(entry.field)
			if err != nil {
				return err
			}
			switch entry.field.Key {
			case fieldKeyDisplayName:
				if entry.clear {
					return fmt.Errorf("%w: display name is required", ErrInvalidValue)
				}
				if err := q.UpdateAccountDisplayName(ctx, dbgen.UpdateAccountDisplayNameParams{
					AccountID:   accountID,
					DisplayName: entry.columns.first().stringValue,
				}); err != nil {
					return fmt.Errorf("update display name: %w", err)
				}
				continue
			case fieldKeyHeadline:
				headline := entry.columns.first().stringValue
				if err := q.UpdateMembershipHeadline(ctx, dbgen.UpdateMembershipHeadlineParams{
					NetworkID: networkID,
					AccountID: accountID,
					Headline:  &headline,
				}); err != nil {
					return fmt.Errorf("update headline: %w", err)
				}
				continue
			}

			if err := q.DeleteNetworkProfileValues(ctx, dbgen.DeleteNetworkProfileValuesParams{
				NetworkID:  networkID,
				AccountID:  accountID,
				FieldDefID: fieldID,
			}); err != nil {
				return fmt.Errorf("clear Network values for %s: %w", entry.field.Key, err)
			}
			if entry.field.Origin == ScopePlatform {
				if err := q.DeletePersonProfileValues(ctx, dbgen.DeletePersonProfileValuesParams{
					AccountID:  accountID,
					FieldDefID: fieldID,
				}); err != nil {
					return fmt.Errorf("clear person values for %s: %w", entry.field.Key, err)
				}
			}
			if entry.clear {
				continue
			}
			for ordinal, columns := range entry.columns.rows {
				var personValueID *int64
				if entry.field.Origin == ScopePlatform {
					id, err := q.UpsertPersonProfileValue(ctx, dbgen.UpsertPersonProfileValueParams{
						AccountID:  accountID,
						FieldDefID: fieldID,
						Ordinal:    int32(ordinal),
						// person facts carry the value; visibility lives on the projection
						ValueString:    columns.stringPtr(),
						ValueNumber:    columns.numeric(),
						ValueBoolean:   columns.boolPtr(),
						ValueTimestamp: columns.timestamptz(),
						ValueOpaque:    columns.opaque(),
					})
					if err != nil {
						return fmt.Errorf("write person value for %s: %w", entry.field.Key, err)
					}
					personValueID = &id
				}
				if err := q.UpsertNetworkProfileValue(ctx, dbgen.UpsertNetworkProfileValueParams{
					NetworkID:           networkID,
					AccountID:           accountID,
					FieldDefID:          fieldID,
					SourcePersonValueID: personValueID,
					Ordinal:             int32(ordinal),
					ValueString:         columns.stringPtr(),
					ValueNumber:         columns.numeric(),
					ValueBoolean:        columns.boolPtr(),
					ValueTimestamp:      columns.timestamptz(),
					ValueOpaque:         columns.opaque(),
					Visibility:          string(entry.vis),
				}); err != nil {
					return fmt.Errorf("write Network value for %s: %w", entry.field.Key, err)
				}
			}
		}
		if len(changedKeys) > 0 {
			after, _ := json.Marshal(map[string]any{"fields": changedKeys})
			subjectID := tenant.AccountID
			if err := q.InsertMemberAudit(ctx, dbgen.InsertMemberAuditParams{
				NetworkID:      networkID,
				SiteID:         &siteID,
				ActorAccountID: accountID,
				ActionKey:      "profile.member.update",
				SubjectType:    "account",
				SubjectID:      &subjectID,
				CorrelationID:  input.CorrelationID,
				AfterJson:      after,
			}); err != nil {
				return fmt.Errorf("write member audit: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return MemberProfileDTO{}, err
	}
	return s.GetMemberProfile(ctx, tenant)
}

func parseFieldID(field FieldDTO) (int64, error) {
	var id int64
	if _, err := fmt.Sscanf(field.ID, "%d", &id); err != nil || id < 1 {
		return 0, fmt.Errorf("%w: field %q has no persisted definition", ErrInvalidValue, field.Key)
	}
	return id, nil
}

// valueColumns holds one typed value per repeatable ordinal. Exactly one
// column is set per row, matching the one-value CHECK constraint.
type valueColumns struct {
	rows []typedValue
}

func (c valueColumns) first() typedValue {
	if len(c.rows) == 0 {
		return typedValue{}
	}
	return c.rows[0]
}

type typedValue struct {
	kind        string
	stringValue string
	numberValue pgtype.Numeric
	boolValue   bool
	timeValue   pgtype.Timestamptz
	opaqueValue []byte
}

func (v typedValue) stringPtr() *string {
	if v.kind == "string" {
		return &v.stringValue
	}
	return nil
}

func (v typedValue) numeric() pgtype.Numeric {
	if v.kind == "number" {
		return v.numberValue
	}
	return pgtype.Numeric{}
}

func (v typedValue) boolPtr() *bool {
	if v.kind == "boolean" {
		return &v.boolValue
	}
	return nil
}

func (v typedValue) timestamptz() pgtype.Timestamptz {
	if v.kind == "timestamp" {
		return v.timeValue
	}
	return pgtype.Timestamptz{}
}

func (v typedValue) opaque() []byte {
	if v.kind == "opaque" {
		return v.opaqueValue
	}
	return nil
}

func mapValueColumns(field FieldDTO, raw any) (valueColumns, error) {
	values := []any{raw}
	if field.IsRepeatable {
		list, ok := raw.([]any)
		if !ok {
			return valueColumns{}, fmt.Errorf("%w: %s expects a list of values", ErrInvalidValue, field.Key)
		}
		if len(list) == 0 {
			return valueColumns{rows: nil}, nil
		}
		values = list
	}
	result := valueColumns{rows: make([]typedValue, 0, len(values))}
	for _, item := range values {
		mapped, err := mapSingleValue(field, item)
		if err != nil {
			return valueColumns{}, err
		}
		result.rows = append(result.rows, mapped)
	}
	return result, nil
}

func mapSingleValue(field FieldDTO, raw any) (typedValue, error) {
	switch field.Type {
	case "number", "integer", "decimal", "currency":
		var text string
		switch number := raw.(type) {
		case float64:
			text = strconv.FormatFloat(number, 'f', -1, 64)
		case string:
			text = number
		default:
			return typedValue{}, fmt.Errorf("%w: %s expects a number", ErrInvalidValue, field.Key)
		}
		var parsed pgtype.Numeric
		if err := parsed.Scan(text); err != nil {
			return typedValue{}, fmt.Errorf("%w: %s expects a number", ErrInvalidValue, field.Key)
		}
		return typedValue{kind: "number", numberValue: parsed}, nil
	case "boolean", "checkbox":
		flag, ok := raw.(bool)
		if !ok {
			return typedValue{}, fmt.Errorf("%w: %s expects true or false", ErrInvalidValue, field.Key)
		}
		return typedValue{kind: "boolean", boolValue: flag}, nil
	case "date", "datetime":
		text, ok := raw.(string)
		if !ok {
			return typedValue{}, fmt.Errorf("%w: %s expects a date string", ErrInvalidValue, field.Key)
		}
		parsed, err := time.Parse(time.RFC3339, text)
		if err != nil {
			if parsed, err = time.Parse("2006-01-02", text); err != nil {
				return typedValue{}, fmt.Errorf("%w: %s expects an ISO date", ErrInvalidValue, field.Key)
			}
		}
		return typedValue{kind: "timestamp", timeValue: pgtype.Timestamptz{Time: parsed, Valid: true}}, nil
	case "text", "textarea", "long_text", "rich_text", "select", "radio", "url", "email", "phone":
		text, ok := raw.(string)
		if !ok {
			return typedValue{}, fmt.Errorf("%w: %s expects text", ErrInvalidValue, field.Key)
		}
		return typedValue{kind: "string", stringValue: text}, nil
	default:
		encoded, err := json.Marshal(raw)
		if err != nil {
			return typedValue{}, fmt.Errorf("%w: %s has an unreadable value", ErrInvalidValue, field.Key)
		}
		return typedValue{kind: "opaque", opaqueValue: encoded}, nil
	}
}

func rowValue(str *string, num pgtype.Numeric, flag *bool, ts pgtype.Timestamptz, opaque []byte) any {
	switch {
	case str != nil:
		return *str
	case num.Valid:
		value, err := num.Float64Value()
		if err != nil {
			return nil
		}
		return value
	case flag != nil:
		return *flag
	case ts.Valid:
		return ts.Time.UTC().Format(time.RFC3339)
	case len(opaque) > 0:
		var decoded any
		if err := json.Unmarshal(opaque, &decoded); err == nil {
			return decoded
		}
	}
	return nil
}

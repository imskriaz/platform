package profiles

import (
	"fmt"
	"sort"
	"strings"
)

var supportedFieldTypes = map[string]bool{
	"text": true, "textarea": true, "long_text": true, "rich_text": true, "number": true, "integer": true, "decimal": true,
	"currency": true, "date": true, "datetime": true, "boolean": true,
	"select": true, "multi_select": true, "radio": true, "checkbox": true,
	"file": true, "image": true, "video": true, "location": true,
	"user_ref": true, "post_ref": true, "url": true, "email": true, "phone": true,
}

func ResolveSchema(platform SchemaDTO, network *SchemaDTO, policies []FieldPolicyDTO, completion []CompletionRuleDTO, siteID string) (ResolvedSchemaDTO, error) {
	if platform.Scope != ScopePlatform || platform.Status != "active" {
		return ResolvedSchemaDTO{}, ErrPlatformSchemaUnavailable
	}

	resolved := ResolvedSchemaDTO{
		PlatformBindingID: platform.BindingID,
		SiteID:            siteID,
		Version:           fmt.Sprintf("platform:%d", platform.Version),
		Presentation:      clonePresentation(platform.Presentation),
		Sections:          append([]SectionDTO(nil), platform.Sections...),
		Fields:            append([]FieldDTO(nil), platform.Fields...),
	}
	for i := range resolved.Sections {
		resolved.Sections[i].Origin = ScopePlatform
		if override, ok := platform.Presentation.SectionOverrides[resolved.Sections[i].Key]; ok {
			applySectionPresentationUnrestricted(&resolved.Sections[i], override)
		}
	}
	for i := range resolved.Fields {
		resolved.Fields[i].Origin = ScopePlatform
		resolved.Fields[i].Protected = true
		resolved.Fields[i].AllowedVisibility = safeVisibilityFor(resolved.Fields[i])
		normalizeDefaultVisibility(&resolved.Fields[i])
	}

	var networkPresentation PresentationDTO
	if network != nil {
		if network.Scope != ScopeNetwork || network.Status != "active" || network.NetworkID == "" {
			return ResolvedSchemaDTO{}, fmt.Errorf("%w: resolved Network schema must be active and scoped", ErrInvalidDraft)
		}
		resolved.NetworkBindingID = network.BindingID
		resolved.NetworkSchemaKey = network.SchemaKey
		resolved.NetworkSchemaName = network.Name
		resolved.NetworkID = network.NetworkID
		resolved.Version += fmt.Sprintf(";network:%d", network.Version)
		resolved.Presentation = mergePresentation(resolved.Presentation, network.Presentation)
		networkPresentation = network.Presentation
		for _, section := range network.Sections {
			section.Origin = ScopeNetwork
			resolved.Sections = append(resolved.Sections, section)
		}
		for _, field := range network.Fields {
			field.Origin = ScopeNetwork
			field.Protected = false
			field.AllowedVisibility = safeVisibilityFor(field)
			normalizeDefaultVisibility(&field)
			resolved.Fields = append(resolved.Fields, field)
		}
	}

	sections := make(map[string]*SectionDTO, len(resolved.Sections))
	for i := range resolved.Sections {
		section := &resolved.Sections[i]
		if _, duplicate := sections[section.Key]; duplicate {
			return ResolvedSchemaDTO{}, fmt.Errorf("%w: duplicate resolved section key %q", ErrInvalidDraft, section.Key)
		}
		sections[section.Key] = section
		if override, ok := networkPresentation.SectionOverrides[section.Key]; ok {
			applySectionPresentation(section, override)
		}
	}

	fieldIndex := make(map[string]int, len(resolved.Fields))
	for i := range resolved.Fields {
		if _, duplicate := fieldIndex[resolved.Fields[i].Key]; duplicate {
			return ResolvedSchemaDTO{}, fmt.Errorf("%w: duplicate resolved field key %q", ErrInvalidDraft, resolved.Fields[i].Key)
		}
		fieldIndex[resolved.Fields[i].Key] = i
	}
	for _, policy := range policies {
		i, ok := fieldIndex[policy.FieldKey]
		if !ok {
			return ResolvedSchemaDTO{}, fmt.Errorf("%w: policy references unknown field %q", ErrInvalidDraft, policy.FieldKey)
		}
		applyFieldPolicy(&resolved.Fields[i], sections[resolved.Fields[i].GroupKey], policy)
	}
	for _, rule := range completion {
		i, ok := fieldIndex[rule.FieldKey]
		if !ok {
			return ResolvedSchemaDTO{}, fmt.Errorf("%w: completion rule references unknown field %q", ErrInvalidDraft, rule.FieldKey)
		}
		if rule.Weight < 1 || rule.Weight > 100 {
			return ResolvedSchemaDTO{}, fmt.Errorf("%w: completion weight for %q must be between 1 and 100", ErrInvalidDraft, rule.FieldKey)
		}
		resolved.Fields[i].CompletionWeight = rule.Weight
		resolved.Fields[i].CompletionRequired = rule.Required || resolved.Fields[i].IsRequired
	}

	sort.SliceStable(resolved.Sections, func(i, j int) bool { return resolved.Sections[i].SortOrder < resolved.Sections[j].SortOrder })
	sort.SliceStable(resolved.Fields, func(i, j int) bool {
		if resolved.Fields[i].GroupKey == resolved.Fields[j].GroupKey {
			return resolved.Fields[i].SortOrder < resolved.Fields[j].SortOrder
		}
		return resolved.Fields[i].GroupKey < resolved.Fields[j].GroupKey
	})
	return resolved, nil
}

func ValidateNetworkDraft(input NetworkDraftInput, platform SchemaDTO) error {
	if platform.Scope != ScopePlatform || platform.Status != "active" {
		return ErrPlatformSchemaUnavailable
	}
	if !validKey(input.SchemaKey) || strings.TrimSpace(input.Name) == "" {
		return fmt.Errorf("%w: schema_key and name are required", ErrInvalidDraft)
	}
	sectionKeys := make(map[string]bool, len(platform.Sections)+len(input.Sections))
	platformSections := make(map[string]SectionDTO, len(platform.Sections))
	for _, section := range platform.Sections {
		sectionKeys[section.Key] = true
		platformSections[section.Key] = section
	}
	for _, section := range input.Sections {
		if !validKey(section.Key) || strings.TrimSpace(section.Label) == "" {
			return fmt.Errorf("%w: every section requires a valid key and label", ErrInvalidDraft)
		}
		if sectionKeys[section.Key] {
			return fmt.Errorf("%w: section key %q already exists", ErrInvalidDraft, section.Key)
		}
		sectionKeys[section.Key] = true
	}
	for key, override := range input.Presentation.SectionOverrides {
		if !sectionKeys[key] {
			return fmt.Errorf("%w: presentation references unknown section %q", ErrInvalidDraft, key)
		}
		if section, protected := platformSections[key]; protected {
			if (override.Label != nil || override.Description != nil) && !section.AllowNetworkRelabel {
				return fmt.Errorf("%w: Platform section %q cannot be relabelled", ErrInvalidDraft, key)
			}
			if override.Hidden != nil && *override.Hidden && !section.AllowNetworkHide {
				return fmt.Errorf("%w: Platform section %q cannot be hidden", ErrInvalidDraft, key)
			}
			if override.SortOrder != nil && !section.AllowNetworkReorder {
				return fmt.Errorf("%w: Platform section %q cannot be reordered", ErrInvalidDraft, key)
			}
		}
	}

	fieldKeys := make(map[string]bool, len(platform.Fields)+len(input.Fields))
	platformFields := make(map[string]FieldDTO, len(platform.Fields))
	for _, field := range platform.Fields {
		fieldKeys[field.Key] = true
		platformFields[field.Key] = field
	}
	for _, field := range input.Fields {
		if !validKey(field.Key) || strings.TrimSpace(field.Label) == "" || !supportedFieldTypes[field.Type] {
			return fmt.Errorf("%w: field %q has an invalid key, label, or type", ErrInvalidDraft, field.Key)
		}
		if fieldKeys[field.Key] {
			return fmt.Errorf("%w: field key %q already exists", ErrInvalidDraft, field.Key)
		}
		if !sectionKeys[field.GroupKey] {
			return fmt.Errorf("%w: field %q references unknown section %q", ErrInvalidDraft, field.Key, field.GroupKey)
		}
		if !validVisibility(field.DefaultVisibility) {
			return fmt.Errorf("%w: field %q has invalid default visibility", ErrInvalidDraft, field.Key)
		}
		fieldKeys[field.Key] = true
	}
	seenPolicy := map[string]bool{}
	for _, policy := range input.Policies {
		if !fieldKeys[policy.FieldKey] || seenPolicy[policy.FieldKey] {
			return fmt.Errorf("%w: invalid or duplicate policy target %q", ErrInvalidDraft, policy.FieldKey)
		}
		seenPolicy[policy.FieldKey] = true
		for _, visibility := range policy.AllowedVisibility {
			if !validVisibility(visibility) {
				return fmt.Errorf("%w: policy for %q contains invalid visibility", ErrInvalidDraft, policy.FieldKey)
			}
		}
		if policy.DefaultVisibility != nil && !validVisibility(*policy.DefaultVisibility) {
			return fmt.Errorf("%w: policy for %q has invalid default visibility", ErrInvalidDraft, policy.FieldKey)
		}
		if policy.DefaultVisibility != nil && len(policy.AllowedVisibility) > 0 && !containsVisibility(policy.AllowedVisibility, *policy.DefaultVisibility) {
			return fmt.Errorf("%w: policy default visibility for %q is not allowed", ErrInvalidDraft, policy.FieldKey)
		}
		if field, protected := platformFields[policy.FieldKey]; protected {
			section := platformSections[field.GroupKey]
			if policy.LabelOverride != nil && !section.AllowNetworkRelabel {
				return fmt.Errorf("%w: Platform field %q cannot be relabelled", ErrInvalidDraft, policy.FieldKey)
			}
			if policy.Hidden && !section.AllowNetworkHide {
				return fmt.Errorf("%w: Platform field %q cannot be hidden", ErrInvalidDraft, policy.FieldKey)
			}
			if policy.SortOrderOverride != nil && !section.AllowNetworkReorder {
				return fmt.Errorf("%w: Platform field %q cannot be reordered", ErrInvalidDraft, policy.FieldKey)
			}
			if policy.RequiredOverride != nil && field.IsRequired && !*policy.RequiredOverride {
				return fmt.Errorf("%w: Platform field %q cannot be made optional", ErrInvalidDraft, policy.FieldKey)
			}
			if policy.MemberEditableOverride != nil && !field.IsMemberEditable && *policy.MemberEditableOverride {
				return fmt.Errorf("%w: Platform field %q cannot be made member-editable", ErrInvalidDraft, policy.FieldKey)
			}
			if len(policy.AllowedVisibility) > 0 && len(intersectVisibility(safeVisibilityFor(field), policy.AllowedVisibility)) != len(policy.AllowedVisibility) {
				return fmt.Errorf("%w: policy for Platform field %q weakens visibility", ErrInvalidDraft, policy.FieldKey)
			}
		}
	}
	seenRule := map[string]bool{}
	for _, rule := range input.CompletionRules {
		if !fieldKeys[rule.FieldKey] || seenRule[rule.FieldKey] || rule.Weight < 1 || rule.Weight > 100 {
			return fmt.Errorf("%w: invalid completion rule for %q", ErrInvalidDraft, rule.FieldKey)
		}
		seenRule[rule.FieldKey] = true
	}
	return nil
}

func validKey(key string) bool {
	if key == "" || len(key) > 100 {
		return false
	}
	for i, r := range key {
		if (r >= 'a' && r <= 'z') || (i > 0 && r >= '0' && r <= '9') || (i > 0 && r == '_') {
			continue
		}
		return false
	}
	return true
}

func validVisibility(v Visibility) bool {
	return v == VisibilityPublic || v == VisibilityNetwork || v == VisibilityPrivate
}

func safeVisibilityFor(field FieldDTO) []Visibility {
	if field.IsSensitive {
		return []Visibility{VisibilityNetwork, VisibilityPrivate}
	}
	return []Visibility{VisibilityPublic, VisibilityNetwork, VisibilityPrivate}
}

func applyFieldPolicy(field *FieldDTO, section *SectionDTO, policy FieldPolicyDTO) {
	canRelabel, canHide, canReorder := true, true, true
	if field.Origin == ScopePlatform && section != nil {
		canRelabel = section.AllowNetworkRelabel
		canHide = section.AllowNetworkHide
		canReorder = section.AllowNetworkReorder
	}
	if policy.LabelOverride != nil && canRelabel {
		field.Label = *policy.LabelOverride
	}
	if policy.HelpTextOverride != nil && canRelabel {
		field.HelpText = *policy.HelpTextOverride
	}
	if policy.SortOrderOverride != nil && canReorder {
		field.SortOrder = *policy.SortOrderOverride
	}
	if canHide {
		field.Hidden = policy.Hidden
	}
	if policy.RequiredOverride != nil {
		if field.Origin == ScopePlatform {
			field.IsRequired = field.IsRequired || *policy.RequiredOverride
		} else {
			field.IsRequired = *policy.RequiredOverride
		}
	}
	if policy.MemberEditableOverride != nil {
		if field.Origin == ScopePlatform {
			field.IsMemberEditable = field.IsMemberEditable && *policy.MemberEditableOverride
		} else {
			field.IsMemberEditable = *policy.MemberEditableOverride
		}
	}
	allowed := intersectVisibility(safeVisibilityFor(*field), policy.AllowedVisibility)
	if len(allowed) > 0 {
		field.AllowedVisibility = allowed
	}
	if policy.DefaultVisibility != nil && containsVisibility(field.AllowedVisibility, *policy.DefaultVisibility) {
		field.DefaultVisibility = *policy.DefaultVisibility
	}
	if !containsVisibility(field.AllowedVisibility, field.DefaultVisibility) && len(field.AllowedVisibility) > 0 {
		field.DefaultVisibility = field.AllowedVisibility[0]
	}
}

func applySectionPresentation(section *SectionDTO, override SectionPresentationDTO) {
	if override.Label != nil && (section.Origin == ScopeNetwork || section.AllowNetworkRelabel) {
		section.Label = *override.Label
	}
	if override.Description != nil && (section.Origin == ScopeNetwork || section.AllowNetworkRelabel) {
		section.Description = *override.Description
	}
	if override.Hidden != nil && (section.Origin == ScopeNetwork || section.AllowNetworkHide) {
		section.Hidden = *override.Hidden
	}
	if override.SortOrder != nil && (section.Origin == ScopeNetwork || section.AllowNetworkReorder) {
		section.SortOrder = *override.SortOrder
	}
}

func applySectionPresentationUnrestricted(section *SectionDTO, override SectionPresentationDTO) {
	if override.Label != nil {
		section.Label = *override.Label
	}
	if override.Description != nil {
		section.Description = *override.Description
	}
	if override.Hidden != nil {
		section.Hidden = *override.Hidden
	}
	if override.SortOrder != nil {
		section.SortOrder = *override.SortOrder
	}
}

func mergePresentation(base, override PresentationDTO) PresentationDTO {
	result := clonePresentation(base)
	if override.Layout != "" {
		result.Layout = override.Layout
	}
	if result.SectionOverrides == nil {
		result.SectionOverrides = map[string]SectionPresentationDTO{}
	}
	for key, value := range override.SectionOverrides {
		result.SectionOverrides[key] = value
	}
	return result
}

func clonePresentation(value PresentationDTO) PresentationDTO {
	result := PresentationDTO{Layout: value.Layout, SectionOverrides: map[string]SectionPresentationDTO{}}
	for key, override := range value.SectionOverrides {
		result.SectionOverrides[key] = override
	}
	return result
}

func intersectVisibility(base, requested []Visibility) []Visibility {
	if len(requested) == 0 {
		return base
	}
	result := make([]Visibility, 0, len(base))
	for _, visibility := range base {
		if containsVisibility(requested, visibility) {
			result = append(result, visibility)
		}
	}
	return result
}

func containsVisibility(values []Visibility, target Visibility) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

func normalizeDefaultVisibility(field *FieldDTO) {
	if !containsVisibility(field.AllowedVisibility, field.DefaultVisibility) && len(field.AllowedVisibility) > 0 {
		field.DefaultVisibility = field.AllowedVisibility[0]
	}
}

package profiles

import (
	"errors"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
)

func TestResolveSchemaProtectsPlatformPolicyAndAppliesNetworkExtension(t *testing.T) {
	platform := platformFixture()
	relabel := "Network identity"
	hidden := true
	order := 99
	required := false
	editable := true
	public := VisibilityPublic
	network := &SchemaDTO{
		BindingID: "20", Scope: ScopeNetwork, NetworkID: "7", Version: 3, Status: "active",
		Presentation: PresentationDTO{Layout: "compact", SectionOverrides: map[string]SectionPresentationDTO{
			"identity": {Label: &relabel, Hidden: &hidden, SortOrder: &order},
		}},
		Sections: []SectionDTO{{Key: "chapter", Label: "Chapter", SortOrder: 2}},
		Fields: []FieldDTO{{
			ID: "201", Key: "chapter_role", Label: "Chapter role", Type: "text", GroupKey: "chapter",
			IsMemberEditable: true, DefaultVisibility: VisibilityNetwork,
		}},
	}
	policies := []FieldPolicyDTO{
		{FieldKey: "legal_name", LabelOverride: &relabel, Hidden: true, SortOrderOverride: &order, RequiredOverride: &required, MemberEditableOverride: &editable, AllowedVisibility: []Visibility{VisibilityPublic, VisibilityPrivate}, DefaultVisibility: &public},
		{FieldKey: "chapter_role", LabelOverride: &relabel, AllowedVisibility: []Visibility{VisibilityPublic, VisibilityNetwork}},
	}

	resolved, err := ResolveSchema(platform, network, policies, []CompletionRuleDTO{{FieldKey: "chapter_role", Weight: 25, Required: true}}, "70")
	if err != nil {
		t.Fatalf("ResolveSchema() error = %v", err)
	}
	if resolved.NetworkID != "7" || resolved.SiteID != "70" || resolved.Presentation.Layout != "compact" {
		t.Fatalf("unexpected resolved scope: %#v", resolved)
	}
	identity := findSection(t, resolved.Sections, "identity")
	if identity.Label != "Identity" || identity.Hidden || identity.SortOrder != 1 {
		t.Fatalf("protected section was overridden: %#v", identity)
	}
	legalName := findField(t, resolved.Fields, "legal_name")
	if legalName.Label != "Legal name" || legalName.Hidden || legalName.SortOrder != 1 {
		t.Fatalf("protected field presentation was overridden: %#v", legalName)
	}
	if !legalName.IsRequired || legalName.IsMemberEditable {
		t.Fatalf("Network weakened protected requirements: %#v", legalName)
	}
	if containsVisibility(legalName.AllowedVisibility, VisibilityPublic) {
		t.Fatalf("sensitive field exposed publicly: %#v", legalName.AllowedVisibility)
	}
	extension := findField(t, resolved.Fields, "chapter_role")
	if extension.Label != relabel || extension.CompletionWeight != 25 || !extension.CompletionRequired {
		t.Fatalf("Network extension was not resolved: %#v", extension)
	}
}

func TestResolveSchemaRejectsUnknownPolicyTarget(t *testing.T) {
	_, err := ResolveSchema(platformFixture(), nil, []FieldPolicyDTO{{FieldKey: "missing"}}, nil, "")
	if !errors.Is(err, ErrInvalidDraft) {
		t.Fatalf("error = %v, want ErrInvalidDraft", err)
	}
}

func TestValidateNetworkDraft(t *testing.T) {
	platform := platformFixture()
	valid := NetworkDraftInput{
		SchemaKey: "network_profile", Name: "Network profile",
		Sections:        []SectionInput{{Key: "chapter", Label: "Chapter"}},
		Fields:          []FieldInput{{Key: "chapter_role", Label: "Chapter role", Type: "text", GroupKey: "chapter", DefaultVisibility: VisibilityNetwork}},
		Policies:        []FieldPolicyDTO{{FieldKey: "legal_name", AllowedVisibility: []Visibility{VisibilityPrivate}}},
		CompletionRules: []CompletionRuleDTO{{FieldKey: "chapter_role", Weight: 10}},
	}
	if err := ValidateNetworkDraft(valid, platform); err != nil {
		t.Fatalf("valid draft rejected: %v", err)
	}

	duplicate := valid
	duplicate.Fields = []FieldInput{{Key: "legal_name", Label: "Duplicate", Type: "text", GroupKey: "identity", DefaultVisibility: VisibilityPrivate}}
	if err := ValidateNetworkDraft(duplicate, platform); !errors.Is(err, ErrInvalidDraft) {
		t.Fatalf("duplicate Platform field error = %v, want ErrInvalidDraft", err)
	}

	badVisibility := valid
	invalid := Visibility("friends")
	badVisibility.Policies = []FieldPolicyDTO{{FieldKey: "legal_name", AllowedVisibility: []Visibility{VisibilityPrivate}, DefaultVisibility: &invalid}}
	if err := ValidateNetworkDraft(badVisibility, platform); !errors.Is(err, ErrInvalidDraft) {
		t.Fatalf("invalid visibility error = %v, want ErrInvalidDraft", err)
	}

	weakened := valid
	weakened.Policies = []FieldPolicyDTO{{FieldKey: "legal_name", Hidden: true, AllowedVisibility: []Visibility{VisibilityPrivate}}}
	if err := ValidateNetworkDraft(weakened, platform); !errors.Is(err, ErrInvalidDraft) {
		t.Fatalf("weakened Platform policy error = %v, want ErrInvalidDraft", err)
	}
}

func TestSiteScopeCannotMutateProfileConfiguration(t *testing.T) {
	err := requireNetworkMutationScope(tenancy.TenantContext{Scope: "site"})
	if !errors.Is(err, ErrSiteReadOnly) {
		t.Fatalf("error = %v, want ErrSiteReadOnly", err)
	}
	if err := requireNetworkMutationScope(tenancy.TenantContext{Scope: "network"}); err != nil {
		t.Fatalf("Network mutation scope rejected: %v", err)
	}
}

func platformFixture() SchemaDTO {
	return SchemaDTO{
		BindingID: "10", Scope: ScopePlatform, SchemaKey: "profile", Version: 4, Status: "active", IsSystem: true,
		Sections: []SectionDTO{{
			ID: "100", Key: "identity", Label: "Identity", SortOrder: 1, IsSystem: true,
			AllowNetworkHide: false, AllowNetworkRelabel: false, AllowNetworkReorder: false,
		}},
		Fields: []FieldDTO{{
			ID: "101", Key: "legal_name", Label: "Legal name", Type: "text", GroupKey: "identity", SortOrder: 1,
			IsRequired: true, IsSensitive: true, IsMemberEditable: false, DefaultVisibility: VisibilityPrivate,
		}},
	}
}

func findSection(t *testing.T, sections []SectionDTO, key string) SectionDTO {
	t.Helper()
	for _, section := range sections {
		if section.Key == key {
			return section
		}
	}
	t.Fatalf("section %q not found", key)
	return SectionDTO{}
}

func findField(t *testing.T, fields []FieldDTO, key string) FieldDTO {
	t.Helper()
	for _, field := range fields {
		if field.Key == key {
			return field
		}
	}
	t.Fatalf("field %q not found", key)
	return FieldDTO{}
}

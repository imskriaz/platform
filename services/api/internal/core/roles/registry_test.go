package roles

import "testing"

func TestRegistryAcceptsModuleCapabilityContribution(t *testing.T) {
	registry, err := NewRegistry(Contribution{
		Owner:  "forms",
		Groups: []GroupDefinition{{Key: "forms.forms", Name: "Forms", Description: "Form workflows.", Order: 400}},
		Capabilities: []CapabilityDefinition{{
			Key: "forms.submissions", GroupKey: "forms.forms", Name: "Submissions",
			Description: "Manage form submissions.", Scopes: []ScopeType{ScopeNetwork, ScopeSite},
			Actions:  actions("view", "manage"),
			Defaults: map[RoleKey][]Action{RoleUser: {Action("manage")}},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, exists := registry.Capability("forms.submissions"); !exists {
		t.Fatal("module capability was not registered")
	}
}

func TestRegistryRejectsDuplicateAndReservedDefaults(t *testing.T) {
	_, err := NewRegistry(Contribution{
		Owner: "bad-module",
		Capabilities: []CapabilityDefinition{{
			Key: "core.posts", GroupKey: "core.content", Name: "Duplicate",
			Description: "Duplicate core capability.", Scopes: []ScopeType{ScopeSite},
		}},
	})
	if err == nil {
		t.Fatal("duplicate capability was accepted")
	}
	_, err = NewRegistry(Contribution{
		Owner:  "bad-module",
		Groups: []GroupDefinition{{Key: "bad-module.group", Name: "Bad", Description: "Bad defaults.", Order: 1}},
		Capabilities: []CapabilityDefinition{{
			Key: "bad-module.manage", GroupKey: "bad-module.group", Name: "Bad",
			Description: "Bad defaults.", Scopes: []ScopeType{ScopeSite},
			Actions:  actions("view"),
			Defaults: map[RoleKey][]Action{RoleAdmin: {Action("view")}},
		}},
	})
	if err == nil {
		t.Fatal("reserved role defaults were accepted")
	}
}

func TestRegistryRejectsAnotherOwnerNamespace(t *testing.T) {
	_, err := NewRegistry(Contribution{
		Owner:  "forms",
		Groups: []GroupDefinition{{Key: "surveys.forms", Name: "Forms", Description: "Form workflows."}},
	})
	if err == nil {
		t.Fatal("capability group outside the module namespace was accepted")
	}
}

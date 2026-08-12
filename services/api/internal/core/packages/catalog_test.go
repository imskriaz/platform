package packages

import (
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/gofiber/fiber/v3"
)

func testModule(key string, dependencies ...Dependency) Registration {
	return Registration{
		Manifest: Manifest{
			Key: key, Type: TypeModule, Name: strings.ToUpper(key), Summary: key + " module",
			Version: "1.2.0", HostAPI: HostAPIVersion,
			AllowedScopes: []ScopeType{ScopeNetwork, ScopeSite},
			Dependencies:  dependencies,
		},
		RoutePrefix:    "/api/v1/modules/" + key,
		RegisterRoutes: func(fiber.Router) {},
	}
}

func TestCatalogUsesTopologicalOrderAndRejectsRouteOwnershipConflict(t *testing.T) {
	t.Parallel()
	base := testModule("z-base")
	dependent := testModule("a-dependent", Dependency{Key: "z-base", Version: "1.2.0"})
	catalog, err := NewCatalog(dependent, base)
	if err != nil {
		t.Fatal(err)
	}
	ordered := catalog.All()
	if ordered[0].Manifest.Key != "z-base" || ordered[1].Manifest.Key != "a-dependent" {
		t.Fatalf("catalog order = %s, %s", ordered[0].Manifest.Key, ordered[1].Manifest.Key)
	}
	conflicting := testModule("conflicting")
	conflicting.RoutePrefix = base.RoutePrefix
	if _, err := NewCatalog(base, conflicting); err == nil || !strings.Contains(err.Error(), "conflicting route ownership") {
		t.Fatalf("route conflict error = %v", err)
	}
}

func TestCatalogValidatesDependenciesAndCompatibility(t *testing.T) {
	t.Parallel()
	base := testModule("base")
	dependent := testModule("dependent", Dependency{Key: "base", Version: ">=1.0.0 <2.0.0"})
	if _, err := NewCatalog(base, dependent); err != nil {
		t.Fatalf("valid catalog: %v", err)
	}
	for name, registrations := range map[string][]Registration{
		"missing dependency":      {dependent},
		"incompatible dependency": {base, testModule("incompatible", Dependency{Key: "base", Version: ">=2.0.0"})},
		"duplicate key":           {base, base},
		"incompatible host":       {{Manifest: Manifest{Key: "future", Type: TypeLanguage, Name: "Future", Summary: "Future language", Version: "1.0.0", HostAPI: 2, AllowedScopes: []ScopeType{ScopePlatform}}}},
	} {
		registrations := registrations
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			if _, err := NewCatalog(registrations...); err == nil {
				t.Fatal("invalid catalog was accepted")
			}
		})
	}
}

func TestCatalogRejectsDependencyCycle(t *testing.T) {
	t.Parallel()
	first := testModule("first", Dependency{Key: "second", Version: "1.2.0"})
	second := testModule("second", Dependency{Key: "first", Version: "1.2.0"})
	if _, err := NewCatalog(first, second); err == nil || !strings.Contains(err.Error(), "cycle") {
		t.Fatalf("cycle error = %v", err)
	}
}

func TestCatalogCollectsOwnedModuleRoleContributions(t *testing.T) {
	t.Parallel()
	module := testModule("forms")
	module.RoleContribution = roles.Contribution{
		Owner:  "forms",
		Groups: []roles.GroupDefinition{{Key: "forms.forms", Name: "Forms", Description: "Form workflows."}},
	}
	catalog, err := NewCatalog(module)
	if err != nil {
		t.Fatal(err)
	}
	contributions := catalog.RoleContributions()
	if len(contributions) != 1 || contributions[0].Owner != "forms" {
		t.Fatalf("role contributions = %#v", contributions)
	}

	wrongOwner := module
	wrongOwner.RoleContribution.Owner = "another-module"
	if _, err := NewCatalog(wrongOwner); err == nil || !strings.Contains(err.Error(), "role contribution must") {
		t.Fatalf("wrong owner error = %v", err)
	}

	language := EnglishLanguage()
	language.RoleContribution = roles.Contribution{Owner: language.Manifest.Key}
	if _, err := NewCatalog(language); err == nil || !strings.Contains(err.Error(), "cannot register role capabilities") {
		t.Fatalf("language role contribution error = %v", err)
	}
}

func TestEnglishLanguageManifest(t *testing.T) {
	t.Parallel()
	catalog, err := NewCatalog(EnglishLanguage())
	if err != nil {
		t.Fatal(err)
	}
	registration, exists := catalog.Get("english")
	if !exists || registration.Manifest.Type != TypeLanguage || registration.Manifest.Version == "" {
		t.Fatalf("English registration = %#v, exists=%t", registration, exists)
	}
}

func TestModuleScopeAuthority(t *testing.T) {
	t.Parallel()
	networkOnly := testModule("network-only")
	networkOnly.Manifest.AllowedScopes = []ScopeType{ScopeNetwork}
	if _, err := NewCatalog(networkOnly); err != nil {
		t.Fatalf("network-only module: %v", err)
	}
	platformModule := testModule("platform-module")
	platformModule.Manifest.AllowedScopes = []ScopeType{ScopePlatform, ScopeSite}
	if _, err := NewCatalog(platformModule); err == nil || !strings.Contains(err.Error(), "cannot use Platform") {
		t.Fatalf("Platform-scoped module error = %v", err)
	}
}

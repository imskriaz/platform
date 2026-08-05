package authz

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/apicontract"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
)

func TestBuildAdminContextReturnsOnlyAuthorizedScopesAndCapabilities(t *testing.T) {
	tenant := tenancy.TenantContext{
		NetworkID: "7", TenantName: "Engineering Alumni", SiteID: "21", SiteName: "Member Hub",
		AccountID: "101", Domain: "members.example.test", Scope: "site",
	}
	principal := Principal{
		AccountID: "101", SessionID: "5", SessionScope: ScopeNetwork, SessionNetworkID: "7",
		NetworkAccess: true,
		Network: PermissionSet{
			Grants: []string{"admin.*", "cms.content.read"},
			Denies: []string{"admin.database.read"},
		},
	}
	context := BuildAdminContext(tenant, principal, []string{
		"admin.database.read", "admin.sites.read", "cms.content.read", "not valid",
	})

	if context.AccountID != "101" {
		t.Fatalf("account id = %q", context.AccountID)
	}
	wantCapabilities := []string{"admin.sites.read", "cms.content.read"}
	if !reflect.DeepEqual(context.Capabilities, wantCapabilities) {
		t.Fatalf("capabilities = %v, want %v", context.Capabilities, wantCapabilities)
	}
	if len(context.Scopes) != 2 || context.Scopes[0].Type != apicontract.AdminScopeTypeNetwork || context.Scopes[1].Type != apicontract.AdminScopeTypeSite {
		t.Fatalf("scopes = %+v", context.Scopes)
	}
	if context.Scopes[0].Href != "/admin" || context.Scopes[1].Href != "/admin" {
		t.Fatalf("scope links = %+v", context.Scopes)
	}
}

func TestBuildAdminContextPlatformSessionIncludesCurrentHierarchy(t *testing.T) {
	tenant := tenancy.TenantContext{
		NetworkID: "7", TenantName: "Engineering Alumni", SiteID: "21", SiteName: "Member Hub",
		AccountID: "101", Domain: "members.example.test", Scope: "site",
	}
	principal := Principal{
		AccountID: "101", SessionID: "5", SessionScope: ScopePlatform,
		PlatformAccess: true,
		Platform:       PermissionSet{Grants: []string{"admin.database.read"}},
	}
	context := BuildAdminContext(tenant, principal, []string{"admin.database.read"})

	if len(context.Scopes) != 3 || context.Scopes[0].Type != apicontract.AdminScopeTypePlatform {
		t.Fatalf("scopes = %+v", context.Scopes)
	}
	if !reflect.DeepEqual(context.Capabilities, []string{"admin.database.read"}) {
		t.Fatalf("capabilities = %v", context.Capabilities)
	}
	encoded, err := json.Marshal(&context)
	if err != nil {
		t.Fatalf("marshal context: %v", err)
	}
	if strings.Contains(string(encoded), `"type":"platform","id"`) {
		t.Fatalf("Platform scope must omit id: %s", encoded)
	}
}

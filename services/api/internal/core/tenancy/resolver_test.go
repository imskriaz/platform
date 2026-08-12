package tenancy

import "testing"

func TestRouteIndexUsesLongestMatchingPathPrefix(t *testing.T) {
	index := RouteIndex{Routes: []TenantContext{
		{NetworkID: "1", NetworkName: "Network", SiteID: "2", SiteName: "Nested", URL: "https://example.com/community", Origin: "https://example.com", PathPrefix: "/community", Scope: "site", Surface: SiteSurfaceWebsite},
		{NetworkID: "1", NetworkName: "Network", SiteID: "1", SiteName: "Root", URL: "https://example.com", Origin: "https://example.com", PathPrefix: "/", Scope: "site", Surface: SiteSurfaceWebsite},
	}}

	resolved, err := index.resolve("/community/posts")
	if err != nil {
		t.Fatal(err)
	}
	if resolved.SiteID != "2" {
		t.Fatalf("site = %s, want nested Site 2", resolved.SiteID)
	}
}

func TestRouteIndexRejectsUnmatchedPathWithoutRootSite(t *testing.T) {
	index := RouteIndex{Routes: []TenantContext{
		{NetworkID: "1", NetworkName: "Network", SiteID: "2", SiteName: "Nested", URL: "https://example.com/community", Origin: "https://example.com", PathPrefix: "/community", Scope: "site", Surface: SiteSurfaceWebsite},
	}}

	if _, err := index.resolve("/unknown"); err != ErrUnknownSiteURL {
		t.Fatalf("error = %v, want ErrUnknownSiteURL", err)
	}
}

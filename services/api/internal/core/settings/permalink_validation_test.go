package settings

import (
	"errors"
	"strings"
	"testing"
)

func TestNormalizeSitePermalinkSettings(t *testing.T) {
	t.Parallel()
	current := SitePermalinkSettings{}
	current.Revision = permalinkSettingsRevision(current)

	tests := []struct {
		name          string
		structure     string
		categoryBase  string
		tagBase       string
		wantStructure string
		wantCategory  string
		wantTag       string
	}{
		{name: "plain", structure: "", wantStructure: ""},
		{name: "post name", structure: "%postname%", wantStructure: "/%postname%/"},
		{name: "date and name", structure: " //%year%/%monthnum%/%day%//%postname%// ", wantStructure: "/%year%/%monthnum%/%day%/%postname%/"},
		{name: "numeric literal", structure: "archives/%post_id%", wantStructure: "/archives/%post_id%/"},
		{name: "all tokens", structure: "/%year%/%monthnum%/%day%/%hour%/%minute%/%second%/%category%/%author%/%postname%/", wantStructure: "/%year%/%monthnum%/%day%/%hour%/%minute%/%second%/%category%/%author%/%postname%/"},
		{name: "bases", structure: "/%postname%/", categoryBase: " /Topics/ ", tagBase: "Featured-Tags///", wantStructure: "/%postname%/", wantCategory: "topics", wantTag: "featured-tags"},
	}
	for _, test := range tests {
		test := test
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			got, err := NormalizeSitePermalinkSettings(UpdateSitePermalinkSettings{
				Structure: test.structure, CategoryBase: test.categoryBase, TagBase: test.tagBase,
				Revision: current.Revision,
			})
			if err != nil {
				t.Fatal(err)
			}
			if got.Structure != test.wantStructure || got.CategoryBase != test.wantCategory || got.TagBase != test.wantTag {
				t.Fatalf("normalized settings = %#v, want structure %q, category %q, tag %q", got, test.wantStructure, test.wantCategory, test.wantTag)
			}
		})
	}
}

func TestNormalizeSitePermalinkSettingsRejectsInvalidValues(t *testing.T) {
	t.Parallel()
	revision := permalinkSettingsRevision(SitePermalinkSettings{})
	tests := []struct {
		name          string
		structure     string
		categoryBase  string
		tagBase       string
		inputRevision string
	}{
		{name: "missing revision", structure: "/%postname%/"},
		{name: "malformed revision", structure: "/%postname%/", inputRevision: "revision"},
		{name: "missing identity", structure: "/%year%/%monthnum%/", inputRevision: revision},
		{name: "unknown token", structure: "/%unknown%/%postname%/", inputRevision: revision},
		{name: "repeated token", structure: "/%postname%/%postname%/", inputRevision: revision},
		{name: "unclosed token", structure: "/%postname/%post_id%/", inputRevision: revision},
		{name: "encoded delimiter", structure: "/archive%2Fname/%post_id%/", inputRevision: revision},
		{name: "query delimiter", structure: "/%postname%/?draft=1", inputRevision: revision},
		{name: "path traversal", structure: "/../%postname%/", inputRevision: revision},
		{name: "oversized structure", structure: "/" + strings.Repeat("a", 230) + "/%postname%/", inputRevision: revision},
		{name: "nested category base", structure: "/%postname%/", categoryBase: "topics/news", inputRevision: revision},
		{name: "unsafe category base", structure: "/%postname%/", categoryBase: "topics--news", inputRevision: revision},
		{name: "oversized tag base", structure: "/%postname%/", tagBase: strings.Repeat("a", 81), inputRevision: revision},
	}
	for _, test := range tests {
		test := test
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			_, err := NormalizeSitePermalinkSettings(UpdateSitePermalinkSettings{
				Structure: test.structure, CategoryBase: test.categoryBase, TagBase: test.tagBase,
				Revision: test.inputRevision,
			})
			if !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("error = %v, want ErrInvalidInput", err)
			}
		})
	}
}

func TestPermalinkRevisionAndRetrySafety(t *testing.T) {
	t.Parallel()
	plain := SitePermalinkSettings{}
	plain.Revision = permalinkSettingsRevision(plain)
	if len(plain.Revision) != 43 || !permalinkRevisionPattern.MatchString(plain.Revision) {
		t.Fatalf("revision = %q, want 43-character base64url value", plain.Revision)
	}
	postName := SitePermalinkSettings{Structure: "/%postname%/"}
	postName.Revision = permalinkSettingsRevision(postName)
	if postName.Revision == plain.Revision {
		t.Fatal("revision did not change with permalink state")
	}

	replay := UpdateSitePermalinkSettings{Structure: postName.Structure, Revision: plain.Revision}
	if err := validatePermalinkUpdate(postName, replay); err != nil {
		t.Fatalf("idempotent replay error = %v", err)
	}
	staleChange := UpdateSitePermalinkSettings{Structure: "/archives/%post_id%/", Revision: plain.Revision}
	if err := validatePermalinkUpdate(postName, staleChange); !errors.Is(err, ErrRevisionConflict) {
		t.Fatalf("stale change error = %v, want ErrRevisionConflict", err)
	}
	currentChange := staleChange
	currentChange.Revision = postName.Revision
	if err := validatePermalinkUpdate(postName, currentChange); err != nil {
		t.Fatalf("current change error = %v", err)
	}
}

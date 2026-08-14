package post

import (
	"strings"
	"testing"
)

func TestPostTypeRegistryIncludesCanonicalPostAndPage(t *testing.T) {
	registry, err := NewPostTypeRegistry()
	if err != nil {
		t.Fatal(err)
	}

	post, exists := registry.Type(TypePost)
	if !exists {
		t.Fatal("post definition is unavailable")
	}
	if post.Owner != "core" || post.CapabilityKey != "core.posts" || !post.Public || post.Hierarchical {
		t.Fatalf("unexpected post definition: %#v", post)
	}
	if post.RewriteBase != "" {
		t.Fatalf("post rewrite base = %q, want root resolver", post.RewriteBase)
	}
	page, exists := registry.Type(TypePage)
	if !exists {
		t.Fatal("page definition is unavailable")
	}
	if page.Owner != "core" || page.CapabilityKey != "core.pages" || !page.Public || !page.Hierarchical {
		t.Fatalf("unexpected page definition: %#v", page)
	}
	if page.RewriteBase != "" {
		t.Fatalf("page rewrite base = %q, want root resolver", page.RewriteBase)
	}
	if got := keys(registry.Types()); strings.Join(got, ",") != "post,page" {
		t.Fatalf("type order = %v, want [post page]", got)
	}
}

func TestPostTypeRegistryAcceptsNamespacedPackageContribution(t *testing.T) {
	registry, err := NewPostTypeRegistry(PostTypeContribution{
		Owner: "events",
		Types: []PostTypeDefinition{{
			Key: "events.event", Owner: "events",
			Labels:        PostTypeLabels{Name: "Events", SingularName: "Event"},
			CapabilityKey: "events.events", Public: true, Hierarchical: false,
			RewriteBase: "events", EditorFeatures: []string{EditorFeatureTitle, EditorFeatureEditor},
			Taxonomies: []string{"category"}, MenuOrder: 150,
		}},
	})
	if err != nil {
		t.Fatal(err)
	}

	definition, exists := registry.Type("events.event")
	if !exists || definition.Labels.SingularName != "Event" {
		t.Fatalf("event definition = %#v, exists = %v", definition, exists)
	}
	if got := strings.Join(keys(registry.Types()), ","); got != "post,events.event,page" {
		t.Fatalf("type order = %q", got)
	}
}

func TestPostTypeRegistryAllowsPrivateTypeWithoutPublicRoute(t *testing.T) {
	registry, err := NewPostTypeRegistry(PostTypeContribution{
		Owner: "workflow",
		Types: []PostTypeDefinition{{
			Key: "workflow.review", Owner: "workflow",
			Labels:        PostTypeLabels{Name: "Reviews", SingularName: "Review"},
			CapabilityKey: "workflow.reviews", MenuOrder: 300,
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	definition, exists := registry.Type("workflow.review")
	if !exists || definition.Public || definition.RewriteBase != "" {
		t.Fatalf("private definition = %#v, exists = %v", definition, exists)
	}
}

func TestPostTypeRegistryRequiresPublicPackageRewriteBase(t *testing.T) {
	_, err := NewPostTypeRegistry(PostTypeContribution{
		Owner: "events",
		Types: []PostTypeDefinition{{
			Key: "events.event", Owner: "events",
			Labels:        PostTypeLabels{Name: "Events", SingularName: "Event"},
			CapabilityKey: "events.events", Public: true, MenuOrder: 150,
		}},
	})
	if err == nil || !strings.Contains(err.Error(), "requires a rewrite base") {
		t.Fatalf("missing public rewrite base error = %v", err)
	}
}

func TestPostTypeRegistryIsImmutableThroughInputsAndOutputs(t *testing.T) {
	features := []string{EditorFeatureTitle}
	contribution := PostTypeContribution{
		Owner: "events",
		Types: []PostTypeDefinition{{
			Key: "events.event", Owner: "events",
			Labels:        PostTypeLabels{Name: "Events", SingularName: "Event"},
			CapabilityKey: "events.events", Public: true, RewriteBase: "events",
			EditorFeatures: features, MenuOrder: 150,
		}},
	}
	registry, err := NewPostTypeRegistry(contribution)
	if err != nil {
		t.Fatal(err)
	}

	features[0] = "mutated-input"
	fromLookup, _ := registry.Type("events.event")
	fromLookup.EditorFeatures[0] = "mutated-lookup"
	fromList := registry.Types()
	fromList[1].EditorFeatures[0] = "mutated-list"

	actual, _ := registry.Type("events.event")
	if got := actual.EditorFeatures[0]; got != EditorFeatureTitle {
		t.Fatalf("registered editor feature mutated to %q", got)
	}
}

func TestPostTypeRegistryRejectsInvalidContributions(t *testing.T) {
	valid := PostTypeDefinition{
		Key: "events.event", Owner: "events",
		Labels:        PostTypeLabels{Name: "Events", SingularName: "Event"},
		CapabilityKey: "events.events", Public: true, RewriteBase: "events", MenuOrder: 150,
	}
	tests := []struct {
		name         string
		contribution PostTypeContribution
	}{
		{name: "reserved owner", contribution: PostTypeContribution{Owner: "core", Types: []PostTypeDefinition{valid}}},
		{name: "empty types", contribution: PostTypeContribution{Owner: "events"}},
		{name: "different definition owner", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.Owner = "calendar" })},
		{name: "type outside owner namespace", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.Key = "event" })},
		{name: "capability outside owner namespace", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.CapabilityKey = "core.posts" })},
		{name: "invalid label", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.Labels.Name = " Events" })},
		{name: "oversized label", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.Labels.Name = strings.Repeat("a", maxLabelCharacters+1) })},
		{name: "invalid rewrite", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.RewriteBase = "event/list" })},
		{name: "invalid menu order", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.MenuOrder = -1 })},
		{name: "repeated feature", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.EditorFeatures = []string{"title", "title"} })},
		{name: "repeated taxonomy", contribution: contributionWith(valid, func(value *PostTypeDefinition) { value.Taxonomies = []string{"category", "category"} })},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if _, err := NewPostTypeRegistry(test.contribution); err == nil {
				t.Fatal("invalid contribution was accepted")
			}
		})
	}
}

func TestPostTypeRegistryRejectsDuplicateTypeAndRewriteRoute(t *testing.T) {
	definition := PostTypeDefinition{
		Key: "events.event", Owner: "events",
		Labels:        PostTypeLabels{Name: "Events", SingularName: "Event"},
		CapabilityKey: "events.events", Public: true, RewriteBase: "events", MenuOrder: 150,
	}
	_, err := NewPostTypeRegistry(
		PostTypeContribution{Owner: "events", Types: []PostTypeDefinition{definition}},
		PostTypeContribution{Owner: "events", Types: []PostTypeDefinition{definition}},
	)
	if err == nil || !strings.Contains(err.Error(), "duplicate post type") {
		t.Fatalf("duplicate error = %v", err)
	}

	other := definition
	other.Key = "calendar.event"
	other.Owner = "calendar"
	other.CapabilityKey = "calendar.events"
	_, err = NewPostTypeRegistry(
		PostTypeContribution{Owner: "events", Types: []PostTypeDefinition{definition}},
		PostTypeContribution{Owner: "calendar", Types: []PostTypeDefinition{other}},
	)
	if err == nil || !strings.Contains(err.Error(), "collides") {
		t.Fatalf("rewrite collision error = %v", err)
	}
}

func TestPostTypeRegistryUsesKeyAsDeterministicOrderTieBreaker(t *testing.T) {
	registry, err := NewPostTypeRegistry(PostTypeContribution{
		Owner: "events",
		Types: []PostTypeDefinition{
			{Key: "events.zebra", Owner: "events", Labels: PostTypeLabels{Name: "Zebras", SingularName: "Zebra"}, CapabilityKey: "events.zebras", Public: true, RewriteBase: "zebras", MenuOrder: 150},
			{Key: "events.alpha", Owner: "events", Labels: PostTypeLabels{Name: "Alphas", SingularName: "Alpha"}, CapabilityKey: "events.alphas", Public: true, RewriteBase: "alphas", MenuOrder: 150},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(keys(registry.Types()), ","); got != "post,events.alpha,events.zebra,page" {
		t.Fatalf("type order = %q", got)
	}
}

func contributionWith(definition PostTypeDefinition, mutate func(*PostTypeDefinition)) PostTypeContribution {
	mutate(&definition)
	return PostTypeContribution{Owner: "events", Types: []PostTypeDefinition{definition}}
}

func keys(definitions []PostTypeDefinition) []string {
	result := make([]string, len(definitions))
	for index, definition := range definitions {
		result[index] = definition.Key
	}
	return result
}

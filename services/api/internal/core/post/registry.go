package post

import (
	"fmt"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"
)

const (
	EditorFeatureTitle          = "title"
	EditorFeatureEditor         = "editor"
	EditorFeatureExcerpt        = "excerpt"
	EditorFeatureAuthor         = "author"
	EditorFeatureRevisions      = "revisions"
	EditorFeaturePageAttributes = "page-attributes"
)

const (
	maxPostTypeContributions = 1000
	maxPostTypesPerOwner     = 100
	maxPostTypeKeyBytes      = 60
	maxRegistryKeyBytes      = 160
	maxLabelCharacters       = 120
	maxDefinitionItems       = 32
	maxMenuOrder             = 1_000_000
)

var (
	postTypeKeyPattern  = regexp.MustCompile(`^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$`)
	registryItemPattern = regexp.MustCompile(`^[a-z][a-z0-9]*(?:[-.][a-z0-9]+)*$`)
	rewriteBasePattern  = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
)

// PostTypeLabels contains the user-facing vocabulary for a post type. Name and
// SingularName are required. The action labels are optional so a UI can compose
// its own sentence while still using explicit package copy where it is supplied.
type PostTypeLabels struct {
	Name         string `json:"name"`
	SingularName string `json:"singular_name"`
	AddNewItem   string `json:"add_new_item"`
	EditItem     string `json:"edit_item"`
	ViewItem     string `json:"view_item"`
	SearchItems  string `json:"search_items"`
	NotFound     string `json:"not_found"`
}

// PostTypeDefinition is compiled application metadata. Post records remain the
// sole authority for content; definitions are deliberately never stored in the
// database.
type PostTypeDefinition struct {
	Key            string         `json:"key"`
	Owner          string         `json:"owner"`
	Labels         PostTypeLabels `json:"labels"`
	CapabilityKey  string         `json:"capability_key"`
	Public         bool           `json:"public"`
	Hierarchical   bool           `json:"hierarchical"`
	RewriteBase    string         `json:"rewrite_base"`
	EditorFeatures []string       `json:"editor_features"`
	Taxonomies     []string       `json:"taxonomies"`
	MenuOrder      int            `json:"menu_order"`
}

// PostTypeContribution declares the post types compiled into one package.
type PostTypeContribution struct {
	Owner string
	Types []PostTypeDefinition
}

// PostTypeRegistry is immutable after construction. Its accessors return
// defensive copies so callers cannot change the compiled definitions.
type PostTypeRegistry struct {
	byKey   map[string]PostTypeDefinition
	ordered []PostTypeDefinition
}

// NewPostTypeRegistry builds the canonical registry and then applies compiled
// package contributions. The core post and page definitions cannot be replaced.
func NewPostTypeRegistry(contributions ...PostTypeContribution) (*PostTypeRegistry, error) {
	if len(contributions) > maxPostTypeContributions {
		return nil, fmt.Errorf("post type registry exceeds %d contributions", maxPostTypeContributions)
	}

	registry := &PostTypeRegistry{byKey: make(map[string]PostTypeDefinition)}
	routes := make(map[string]string)
	for _, definition := range corePostTypeDefinitions() {
		if err := registry.add(definition, routes); err != nil {
			return nil, fmt.Errorf("invalid core post type %q: %w", definition.Key, err)
		}
	}
	for _, contribution := range contributions {
		if err := registry.addContribution(contribution, routes); err != nil {
			return nil, err
		}
	}

	registry.ordered = make([]PostTypeDefinition, 0, len(registry.byKey))
	for _, definition := range registry.byKey {
		registry.ordered = append(registry.ordered, clonePostTypeDefinition(definition))
	}
	sort.Slice(registry.ordered, func(i, j int) bool {
		if registry.ordered[i].MenuOrder != registry.ordered[j].MenuOrder {
			return registry.ordered[i].MenuOrder < registry.ordered[j].MenuOrder
		}
		return registry.ordered[i].Key < registry.ordered[j].Key
	})
	return registry, nil
}

func (r *PostTypeRegistry) addContribution(contribution PostTypeContribution, routes map[string]string) error {
	owner := strings.TrimSpace(contribution.Owner)
	if owner == "core" {
		return fmt.Errorf("post type contribution owner %q is reserved", owner)
	}
	if !validRegistryKey(owner) {
		return fmt.Errorf("post type contribution has invalid owner %q", contribution.Owner)
	}
	if len(contribution.Types) == 0 || len(contribution.Types) > maxPostTypesPerOwner {
		return fmt.Errorf("post type contribution %q requires one to %d definitions", owner, maxPostTypesPerOwner)
	}

	namespace := owner + "."
	for _, definition := range contribution.Types {
		if definition.Owner != owner {
			return fmt.Errorf("post type %q owner must equal contribution owner %q", definition.Key, owner)
		}
		if !strings.HasPrefix(definition.Key, namespace) {
			return fmt.Errorf("post type %q must use owner namespace %q", definition.Key, namespace)
		}
		if !strings.HasPrefix(definition.CapabilityKey, namespace) {
			return fmt.Errorf("post type %q capability must use owner namespace %q", definition.Key, namespace)
		}
		if err := r.add(definition, routes); err != nil {
			return fmt.Errorf("post type contribution %q: %w", owner, err)
		}
	}
	return nil
}

func (r *PostTypeRegistry) add(definition PostTypeDefinition, routes map[string]string) error {
	if err := validatePostTypeDefinition(definition); err != nil {
		return err
	}
	if _, exists := r.byKey[definition.Key]; exists {
		return fmt.Errorf("duplicate post type %q", definition.Key)
	}
	if definition.RewriteBase != "" {
		if existing, exists := routes[definition.RewriteBase]; exists {
			return fmt.Errorf("post type %q rewrite base %q collides with post type %q", definition.Key, definition.RewriteBase, existing)
		}
	}

	definition = clonePostTypeDefinition(definition)
	r.byKey[definition.Key] = definition
	if definition.RewriteBase != "" {
		routes[definition.RewriteBase] = definition.Key
	}
	return nil
}

func validatePostTypeDefinition(definition PostTypeDefinition) error {
	if len(definition.Key) > maxPostTypeKeyBytes || !postTypeKeyPattern.MatchString(definition.Key) {
		return fmt.Errorf("post type has invalid key %q", definition.Key)
	}
	if !validRegistryKey(definition.Owner) {
		return fmt.Errorf("post type %q has invalid owner %q", definition.Key, definition.Owner)
	}
	if err := validatePostTypeLabels(definition.Key, definition.Labels); err != nil {
		return err
	}
	if !validRegistryKey(definition.CapabilityKey) {
		return fmt.Errorf("post type %q has invalid capability key %q", definition.Key, definition.CapabilityKey)
	}
	if definition.Owner != "core" && definition.Public && definition.RewriteBase == "" {
		return fmt.Errorf("public post type %q requires a rewrite base", definition.Key)
	}
	if definition.RewriteBase != "" && (len(definition.RewriteBase) > maxPostTypeKeyBytes || !rewriteBasePattern.MatchString(definition.RewriteBase)) {
		return fmt.Errorf("post type %q has invalid rewrite base %q", definition.Key, definition.RewriteBase)
	}
	if definition.MenuOrder < 0 || definition.MenuOrder > maxMenuOrder {
		return fmt.Errorf("post type %q has invalid menu order %d", definition.Key, definition.MenuOrder)
	}
	if err := validateUniqueItems(definition.Key, "editor feature", definition.EditorFeatures); err != nil {
		return err
	}
	if err := validateUniqueItems(definition.Key, "taxonomy", definition.Taxonomies); err != nil {
		return err
	}
	return nil
}

func validatePostTypeLabels(key string, labels PostTypeLabels) error {
	values := []struct {
		name     string
		value    string
		required bool
	}{
		{name: "name", value: labels.Name, required: true},
		{name: "singular_name", value: labels.SingularName, required: true},
		{name: "add_new_item", value: labels.AddNewItem},
		{name: "edit_item", value: labels.EditItem},
		{name: "view_item", value: labels.ViewItem},
		{name: "search_items", value: labels.SearchItems},
		{name: "not_found", value: labels.NotFound},
	}
	for _, candidate := range values {
		if candidate.value != strings.TrimSpace(candidate.value) ||
			candidate.required && candidate.value == "" ||
			utf8.RuneCountInString(candidate.value) > maxLabelCharacters {
			return fmt.Errorf("post type %q has invalid %s label", key, candidate.name)
		}
	}
	return nil
}

func validateUniqueItems(key, itemName string, values []string) error {
	if len(values) > maxDefinitionItems {
		return fmt.Errorf("post type %q exceeds %d %ss", key, maxDefinitionItems, itemName)
	}
	seen := make(map[string]bool, len(values))
	for _, value := range values {
		if !validRegistryKey(value) || seen[value] {
			return fmt.Errorf("post type %q has invalid or repeated %s %q", key, itemName, value)
		}
		seen[value] = true
	}
	return nil
}

func validRegistryKey(value string) bool {
	return len(value) <= maxRegistryKeyBytes && registryItemPattern.MatchString(value)
}

// Type returns a defensive copy of one definition.
func (r *PostTypeRegistry) Type(key string) (PostTypeDefinition, bool) {
	definition, exists := r.byKey[key]
	if !exists {
		return PostTypeDefinition{}, false
	}
	return clonePostTypeDefinition(definition), true
}

// Types returns all definitions ordered by menu order and then key.
func (r *PostTypeRegistry) Types() []PostTypeDefinition {
	result := make([]PostTypeDefinition, len(r.ordered))
	for index, definition := range r.ordered {
		result[index] = clonePostTypeDefinition(definition)
	}
	return result
}

func clonePostTypeDefinition(definition PostTypeDefinition) PostTypeDefinition {
	definition.EditorFeatures = append([]string(nil), definition.EditorFeatures...)
	definition.Taxonomies = append([]string(nil), definition.Taxonomies...)
	return definition
}

func corePostTypeDefinitions() []PostTypeDefinition {
	return []PostTypeDefinition{
		{
			Key: TypePost, Owner: "core",
			Labels: PostTypeLabels{
				Name: "Posts", SingularName: "Post", AddNewItem: "Add new post", EditItem: "Edit post",
				ViewItem: "View post", SearchItems: "Search posts", NotFound: "No posts found",
			},
			CapabilityKey: "core.posts", Public: true, Hierarchical: false,
			EditorFeatures: []string{EditorFeatureTitle, EditorFeatureEditor, EditorFeatureExcerpt, EditorFeatureAuthor, EditorFeatureRevisions},
			Taxonomies:     []string{"category", "tag"}, MenuOrder: 100,
		},
		{
			Key: TypePage, Owner: "core",
			Labels: PostTypeLabels{
				Name: "Pages", SingularName: "Page", AddNewItem: "Add new page", EditItem: "Edit page",
				ViewItem: "View page", SearchItems: "Search pages", NotFound: "No pages found",
			},
			CapabilityKey: "core.pages", Public: true, Hierarchical: true,
			EditorFeatures: []string{EditorFeatureTitle, EditorFeatureEditor, EditorFeatureExcerpt, EditorFeatureAuthor, EditorFeatureRevisions, EditorFeaturePageAttributes},
			MenuOrder:      200,
		},
	}
}

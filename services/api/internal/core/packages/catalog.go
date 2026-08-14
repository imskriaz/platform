package packages

import (
	"fmt"
	"regexp"
	"sort"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/core/post"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/coreos/go-semver/semver"
	"github.com/gofiber/fiber/v3"
)

var packageKeyPattern = regexp.MustCompile(`^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`)
var semanticVersionPattern = regexp.MustCompile(`^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$`)
var routePrefixPattern = regexp.MustCompile(`^/api/v1/modules/[a-z0-9-]+(?:/[a-z0-9-]+)*$`)
var localePattern = regexp.MustCompile(`^[a-z]{2,3}(?:-[A-Z]{2})?$`)
var languagePathSegmentPattern = regexp.MustCompile(`^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$`)

type Registration struct {
	Manifest         Manifest
	RoutePrefix      string
	RegisterRoutes   func(fiber.Router)
	RoleContribution roles.Contribution
	PostTypes        []post.PostTypeDefinition
}

type Catalog struct {
	ordered       []Registration
	registrations map[string]Registration
}

func NewCatalog(registrations ...Registration) (*Catalog, error) {
	if len(registrations) > 1000 {
		return nil, fmt.Errorf("package catalog exceeds 1000 compiled packages")
	}
	catalog := &Catalog{registrations: make(map[string]Registration, len(registrations))}
	routeOwners := make(map[string]string)
	languageLocaleOwners := make(map[string]string)
	languagePathOwners := make(map[string]string)
	for _, registration := range registrations {
		manifest := registration.Manifest
		if err := validateManifest(manifest); err != nil {
			return nil, err
		}
		if _, exists := catalog.registrations[manifest.Key]; exists {
			return nil, fmt.Errorf("package catalog contains duplicate key %q", manifest.Key)
		}
		if manifest.Type == TypeModule && registration.RegisterRoutes == nil {
			return nil, fmt.Errorf("module %q has no route registration entry point", manifest.Key)
		}
		if manifest.Type == TypeModule {
			if !validRoutePrefix(registration.RoutePrefix) {
				return nil, fmt.Errorf("module %q has invalid owned route prefix %q", manifest.Key, registration.RoutePrefix)
			}
			for prefix, owner := range routeOwners {
				if registration.RoutePrefix == prefix || strings.HasPrefix(registration.RoutePrefix, prefix+"/") || strings.HasPrefix(prefix, registration.RoutePrefix+"/") {
					return nil, fmt.Errorf("modules %q and %q have conflicting route ownership at %q and %q", owner, manifest.Key, prefix, registration.RoutePrefix)
				}
			}
			routeOwners[registration.RoutePrefix] = manifest.Key
		}
		if manifest.Type != TypeModule && registration.RegisterRoutes != nil {
			return nil, fmt.Errorf("%s package %q cannot register module routes", manifest.Type, manifest.Key)
		}
		if manifest.Type != TypeModule && registration.RoutePrefix != "" {
			return nil, fmt.Errorf("%s package %q cannot own module routes", manifest.Type, manifest.Key)
		}
		hasRoleContribution := registration.RoleContribution.Owner != "" ||
			len(registration.RoleContribution.Groups) > 0 ||
			len(registration.RoleContribution.Capabilities) > 0
		if hasRoleContribution && manifest.Type != TypeModule {
			return nil, fmt.Errorf("%s package %q cannot register role capabilities", manifest.Type, manifest.Key)
		}
		if hasRoleContribution && registration.RoleContribution.Owner != manifest.Key {
			return nil, fmt.Errorf("module %q role contribution must use its package key as owner", manifest.Key)
		}
		if len(registration.PostTypes) > 0 && manifest.Type != TypeModule {
			return nil, fmt.Errorf("%s package %q cannot register post types", manifest.Type, manifest.Key)
		}
		if len(registration.PostTypes) > 100 {
			return nil, fmt.Errorf("module %q registers too many post types", manifest.Key)
		}
		for _, definition := range registration.PostTypes {
			if definition.Owner != manifest.Key {
				return nil, fmt.Errorf("module %q post type %q must use the package owner", manifest.Key, definition.Key)
			}
			if !contributesPostTypeCapability(registration.RoleContribution, definition.CapabilityKey) {
				return nil, fmt.Errorf("module %q post type %q requires capability %q with the standard content actions", manifest.Key, definition.Key, definition.CapabilityKey)
			}
		}
		if manifest.Type == TypeLanguage {
			if owner, exists := languageLocaleOwners[manifest.Language.Locale]; exists {
				return nil, fmt.Errorf("language packages %q and %q use locale %q", owner, manifest.Key, manifest.Language.Locale)
			}
			if owner, exists := languagePathOwners[manifest.Language.PathSegment]; exists {
				return nil, fmt.Errorf("language packages %q and %q use path segment %q", owner, manifest.Key, manifest.Language.PathSegment)
			}
			languageLocaleOwners[manifest.Language.Locale] = manifest.Key
			languagePathOwners[manifest.Language.PathSegment] = manifest.Key
		}
		catalog.registrations[manifest.Key] = registration
		catalog.ordered = append(catalog.ordered, registration)
	}
	for _, registration := range catalog.ordered {
		for _, dependency := range registration.Manifest.Dependencies {
			available, exists := catalog.registrations[dependency.Key]
			if !exists {
				return nil, fmt.Errorf("package %q requires unavailable package %q", registration.Manifest.Key, dependency.Key)
			}
			if !versionMatches(available.Manifest.Version, dependency.Version) {
				return nil, fmt.Errorf("package %q requires %q version %q, available version is %q", registration.Manifest.Key, dependency.Key, dependency.Version, available.Manifest.Version)
			}
		}
	}
	if cycle := catalog.dependencyCycle(); len(cycle) > 0 {
		return nil, fmt.Errorf("package dependency cycle: %s", strings.Join(cycle, " -> "))
	}
	catalog.ordered = catalog.topologicalOrder()
	return catalog, nil
}

func contributesPostTypeCapability(contribution roles.Contribution, capabilityKey string) bool {
	required := map[roles.Action]bool{
		"read_own": true, "read_others": true, "read_private": true, "create": true,
		"edit_own": true, "edit_others": true, "delete_own": true, "delete_others": true, "publish": true,
	}
	for _, capability := range contribution.Capabilities {
		if capability.Key != capabilityKey {
			continue
		}
		for _, action := range capability.Actions {
			delete(required, action.Key)
		}
		return len(required) == 0
	}
	return false
}

func (c *Catalog) RoleContributions() []roles.Contribution {
	contributions := []roles.Contribution{}
	for _, registration := range c.ordered {
		if registration.RoleContribution.Owner != "" ||
			len(registration.RoleContribution.Groups) > 0 ||
			len(registration.RoleContribution.Capabilities) > 0 {
			contributions = append(contributions, registration.RoleContribution)
		}
	}
	return contributions
}

func (c *Catalog) PostTypeContributions() []post.PostTypeContribution {
	contributions := make([]post.PostTypeContribution, 0)
	for _, registration := range c.ordered {
		if len(registration.PostTypes) == 0 {
			continue
		}
		contributions = append(contributions, post.PostTypeContribution{
			Owner: registration.Manifest.Key,
			Types: append([]post.PostTypeDefinition(nil), registration.PostTypes...),
		})
	}
	return contributions
}

func validRoutePrefix(prefix string) bool {
	return len(prefix) <= 240 && routePrefixPattern.MatchString(prefix)
}

func EnglishLanguage() Registration {
	return Registration{Manifest: Manifest{
		Key: "english", Type: TypeLanguage, Name: "English",
		Summary: "English language resources for AlumniCommons.",
		Version: "1.0.0", HostAPI: HostAPIVersion,
		AllowedScopes: []ScopeType{ScopePlatform, ScopeNetwork, ScopeSite},
		Dependencies:  []Dependency{},
		Language:      &Language{Locale: "en", PathSegment: "en"},
	}}
}

func BanglaLanguage() Registration {
	return Registration{Manifest: Manifest{
		Key: "bangla", Type: TypeLanguage, Name: "Bangla",
		Summary: "Bangla language resources for AlumniCommons.",
		Version: "1.0.0", HostAPI: HostAPIVersion,
		AllowedScopes: []ScopeType{ScopePlatform, ScopeNetwork, ScopeSite},
		Dependencies:  []Dependency{},
		Language:      &Language{Locale: "bn", PathSegment: "bn"},
	}}
}

func (c *Catalog) Get(key string) (Registration, bool) {
	registration, ok := c.registrations[key]
	return registration, ok
}

func (c *Catalog) All() []Registration {
	return append([]Registration(nil), c.ordered...)
}

func (c *Catalog) DependencyClosure(key string) []Registration {
	included := map[string]bool{}
	var include func(string)
	include = func(current string) {
		if included[current] {
			return
		}
		included[current] = true
		for _, dependency := range c.registrations[current].Manifest.Dependencies {
			include(dependency.Key)
		}
	}
	include(key)
	result := make([]Registration, 0, len(included))
	for _, registration := range c.ordered {
		if included[registration.Manifest.Key] {
			result = append(result, registration)
		}
	}
	return result
}

func validateManifest(manifest Manifest) error {
	if len(manifest.Key) > 160 || !packageKeyPattern.MatchString(manifest.Key) {
		return fmt.Errorf("package manifest has invalid key %q", manifest.Key)
	}
	if manifest.Type != TypeModule && manifest.Type != TypeTheme && manifest.Type != TypeLanguage {
		return fmt.Errorf("package %q has invalid type %q", manifest.Key, manifest.Type)
	}
	if manifest.Type == TypeLanguage {
		if manifest.Language == nil || !localePattern.MatchString(manifest.Language.Locale) ||
			!languagePathSegmentPattern.MatchString(manifest.Language.PathSegment) {
			return fmt.Errorf("language package %q requires a valid locale and path segment", manifest.Key)
		}
	} else if manifest.Language != nil {
		return fmt.Errorf("%s package %q cannot declare language metadata", manifest.Type, manifest.Key)
	}
	if manifest.Name != strings.TrimSpace(manifest.Name) || manifest.Summary != strings.TrimSpace(manifest.Summary) ||
		manifest.Name == "" || len([]rune(manifest.Name)) > 120 || len([]rune(manifest.Summary)) > 500 {
		return fmt.Errorf("package %q requires a name and summary", manifest.Key)
	}
	if len(manifest.Version) > 64 || !semanticVersionPattern.MatchString(manifest.Version) {
		return fmt.Errorf("package %q has invalid semantic version %q", manifest.Key, manifest.Version)
	}
	if _, err := semver.NewVersion(manifest.Version); err != nil {
		return fmt.Errorf("package %q has invalid semantic version %q", manifest.Key, manifest.Version)
	}
	if manifest.HostAPI != HostAPIVersion {
		return fmt.Errorf("package %q requires host API %d, host provides %d", manifest.Key, manifest.HostAPI, HostAPIVersion)
	}
	if len(manifest.AllowedScopes) == 0 {
		return fmt.Errorf("package %q has no allowed scopes", manifest.Key)
	}
	seenScopes := map[ScopeType]bool{}
	for _, scope := range manifest.AllowedScopes {
		if scope != ScopePlatform && scope != ScopeNetwork && scope != ScopeSite {
			return fmt.Errorf("package %q has invalid scope %q", manifest.Key, scope)
		}
		if seenScopes[scope] {
			return fmt.Errorf("package %q repeats scope %q", manifest.Key, scope)
		}
		seenScopes[scope] = true
	}
	if manifest.Type == TypeModule && seenScopes[ScopePlatform] {
		return fmt.Errorf("module %q cannot use Platform lifecycle scope", manifest.Key)
	}
	if len(manifest.Dependencies) > 100 {
		return fmt.Errorf("package %q declares too many dependencies", manifest.Key)
	}
	seenDependencies := map[string]bool{}
	for _, dependency := range manifest.Dependencies {
		if dependency.Key == manifest.Key || len(dependency.Key) > 160 || !packageKeyPattern.MatchString(dependency.Key) || len(dependency.Version) > 64 || !validVersionConstraint(dependency.Version) {
			return fmt.Errorf("package %q has invalid dependency on %q", manifest.Key, dependency.Key)
		}
		if seenDependencies[dependency.Key] {
			return fmt.Errorf("package %q repeats dependency %q", manifest.Key, dependency.Key)
		}
		seenDependencies[dependency.Key] = true
	}
	return nil
}

func validVersionConstraint(constraint string) bool {
	_, ok := parseVersionConstraint(constraint)
	return ok
}

func versionMatches(version, constraint string) bool {
	checks, ok := parseVersionConstraint(constraint)
	if !ok {
		return false
	}
	current, err := semver.NewVersion(version)
	if err != nil {
		return false
	}
	for _, check := range checks {
		comparison := current.Compare(*check.version)
		if (check.operator == "=" && comparison != 0) ||
			(check.operator == ">" && comparison <= 0) ||
			(check.operator == ">=" && comparison < 0) ||
			(check.operator == "<" && comparison >= 0) ||
			(check.operator == "<=" && comparison > 0) {
			return false
		}
	}
	return true
}

type versionCheck struct {
	operator string
	version  *semver.Version
}

func parseVersionConstraint(value string) ([]versionCheck, bool) {
	parts := strings.Fields(strings.TrimSpace(value))
	if len(parts) == 0 {
		return nil, false
	}
	checks := make([]versionCheck, 0, len(parts))
	for _, part := range parts {
		operator := "="
		versionText := part
		for _, candidate := range []string{">=", "<=", ">", "<", "="} {
			if strings.HasPrefix(part, candidate) {
				operator = candidate
				versionText = strings.TrimPrefix(part, candidate)
				break
			}
		}
		version, err := semver.NewVersion(versionText)
		if err != nil {
			return nil, false
		}
		checks = append(checks, versionCheck{operator: operator, version: version})
	}
	return checks, true
}

func (c *Catalog) dependencyCycle() []string {
	state := map[string]uint8{}
	stack := []string{}
	var visit func(string) []string
	visit = func(key string) []string {
		if state[key] == 1 {
			for index, entry := range stack {
				if entry == key {
					return append(append([]string{}, stack[index:]...), key)
				}
			}
		}
		if state[key] == 2 {
			return nil
		}
		state[key] = 1
		stack = append(stack, key)
		for _, dependency := range c.registrations[key].Manifest.Dependencies {
			if cycle := visit(dependency.Key); len(cycle) > 0 {
				return cycle
			}
		}
		stack = stack[:len(stack)-1]
		state[key] = 2
		return nil
	}
	for _, key := range c.sortedKeys() {
		if cycle := visit(key); len(cycle) > 0 {
			return cycle
		}
	}
	return nil
}

func (c *Catalog) topologicalOrder() []Registration {
	visited := map[string]bool{}
	ordered := make([]Registration, 0, len(c.registrations))
	var visit func(string)
	visit = func(key string) {
		if visited[key] {
			return
		}
		visited[key] = true
		dependencies := append([]Dependency(nil), c.registrations[key].Manifest.Dependencies...)
		sort.Slice(dependencies, func(i, j int) bool { return dependencies[i].Key < dependencies[j].Key })
		for _, dependency := range dependencies {
			visit(dependency.Key)
		}
		ordered = append(ordered, c.registrations[key])
	}
	for _, key := range c.sortedKeys() {
		visit(key)
	}
	return ordered
}

func (c *Catalog) sortedKeys() []string {
	keys := make([]string, 0, len(c.registrations))
	for key := range c.registrations {
		keys = append(keys, key)
	}
	sort.Slice(keys, func(i, j int) bool {
		left, right := c.registrations[keys[i]].Manifest, c.registrations[keys[j]].Manifest
		if left.Type != right.Type {
			return left.Type < right.Type
		}
		return left.Key < right.Key
	})
	return keys
}

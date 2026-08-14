package post

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

type Service struct {
	repository *Repository
	roles      *roles.Service
	languages  languageProvider
	permalinks permalinkProvider
	postTypes  *PostTypeRegistry
}

type languageProvider interface {
	ActivePostLanguages(context.Context, LanguageActor, LanguageScope) ([]LanguageOption, error)
}

type permalinkProvider interface {
	PostPermalinkSettings(context.Context, tenancy.TenantContext) (PermalinkSettings, error)
}

func NewService(repository *Repository, roleService *roles.Service, languages languageProvider, permalinks permalinkProvider, postTypes *PostTypeRegistry) *Service {
	return &Service{repository: repository, roles: roleService, languages: languages, permalinks: permalinks, postTypes: postTypes}
}

func (s *Service) ListAdmin(ctx context.Context, tenant tenancy.TenantContext, user auth.User, input ListInput) (Page, error) {
	capability, ok := s.capabilityForType(input.PostType)
	if !ok {
		return Page{}, ErrInvalidInput
	}
	readOwn, err := s.allowed(ctx, tenant, user, capability, "read_own")
	if err != nil {
		return Page{}, err
	}
	readOthers, err := s.allowed(ctx, tenant, user, capability, "read_others")
	if err != nil {
		return Page{}, err
	}
	readPrivate, err := s.allowed(ctx, tenant, user, capability, "read_private")
	if err != nil {
		return Page{}, err
	}
	if !readOwn && !readOthers {
		return Page{}, ErrForbidden
	}
	value, err := s.repository.ListAdmin(ctx, tenant, input, AccessFilter{
		UserID: user.ID, ReadOwn: readOwn, ReadOthers: readOthers, ReadUnpublished: readPrivate,
	})
	if err != nil {
		return Page{}, err
	}
	if err := s.addPostPermalinks(ctx, tenant, user, value.Items); err != nil {
		return Page{}, err
	}
	return value, nil
}

func (s *Service) ListPublished(ctx context.Context, tenant tenancy.TenantContext, input pagination.Input) (PublishedPage, error) {
	value, err := s.repository.ListPublished(ctx, tenant, input)
	if err != nil {
		return PublishedPage{}, err
	}
	languages, err := s.activeLanguages(ctx, tenant, auth.User{})
	if err != nil {
		return PublishedPage{}, err
	}
	settings, err := s.permalinkSettings(ctx, tenant)
	if err != nil {
		return PublishedPage{}, err
	}
	segments := languageSegments(languages)
	for index := range value.Items {
		definition, ok := s.postTypes.Type(value.Items[index].PostType)
		if !ok {
			return PublishedPage{}, ErrInvalidInput
		}
		path, ok := publishedPermalinkPath(value.Items[index], definition, settings.Structure, segments)
		if !ok {
			return PublishedPage{}, ErrInvalidInput
		}
		value.Items[index].PermalinkPath = path
	}
	return value, nil
}

func publishedPermalinkPath(item PublishedPost, definition PostTypeDefinition, structure string, segments map[string]string) (string, bool) {
	return permalinkPath(Post{
		ID: item.ID, AuthorUserID: item.AuthorUserID, AuthorSlug: item.AuthorSlug, PostType: item.PostType,
		Locale: item.Locale, PrimaryLocale: item.PrimaryLocale, Slug: item.Slug,
		PrimaryCategorySlug: item.PrimaryCategorySlug, PublishedAt: item.PublishedAt, CreatedAt: item.CreatedAt,
	}, definition, structure, segments)
}

func (s *Service) Get(ctx context.Context, tenant tenancy.TenantContext, user auth.User, id string) (Post, error) {
	item, err := s.repository.Get(ctx, tenant, id)
	if err != nil {
		return Post{}, err
	}
	if err := s.requireRead(ctx, tenant, user, item); err != nil {
		return Post{}, err
	}
	path, err := s.postPermalink(ctx, tenant, user, item)
	if err != nil {
		return Post{}, err
	}
	item.PermalinkPath = path
	return item, nil
}

func (s *Service) Create(ctx context.Context, tenant tenancy.TenantContext, user auth.User, input CreateInput) (Post, error) {
	normalized, err := normalizeCreateInput(input)
	if err != nil {
		return Post{}, err
	}
	definition, ok := s.postType(normalized.PostType)
	if !ok {
		return Post{}, ErrInvalidInput
	}
	if !definitionSupportsAssignments(definition, normalized.CategoryTermIDs, normalized.TagTermIDs) {
		return Post{}, ErrInvalidInput
	}
	capability := definition.CapabilityKey
	allowed, err := s.allowed(ctx, tenant, user, capability, "create")
	if err != nil {
		return Post{}, err
	}
	if !allowed {
		return Post{}, ErrForbidden
	}
	if err := s.requireActiveLocale(ctx, tenant, user, normalized.Locale); err != nil {
		return Post{}, err
	}
	item, err := s.repository.Create(ctx, tenant, user.ID, normalized)
	if err != nil {
		return Post{}, err
	}
	item.PermalinkPath, err = s.postPermalink(ctx, tenant, user, item)
	return item, err
}

func (s *Service) Update(ctx context.Context, tenant tenancy.TenantContext, user auth.User, id string, input UpdateInput) (Post, error) {
	normalized, err := normalizeUpdateInput(input)
	if err != nil {
		return Post{}, err
	}
	current, err := s.repository.Get(ctx, tenant, id)
	if err != nil {
		return Post{}, err
	}
	if err := s.requireOwnerAction(ctx, tenant, user, current, "edit_own", "edit_others"); err != nil {
		return Post{}, err
	}
	if err := s.requireActiveLocale(ctx, tenant, user, normalized.Locale); err != nil {
		return Post{}, err
	}
	definition, ok := s.postType(current.PostType)
	if !ok || !definitionSupportsAssignments(definition, normalized.CategoryTermIDs, normalized.TagTermIDs) ||
		!definitionSupportsAssignments(definition, normalized.ExpectedCategoryTermIDs, normalized.ExpectedTagTermIDs) {
		return Post{}, ErrInvalidInput
	}
	if normalized.Status == StatusPublished && current.Status != StatusPublished {
		capability, ok := s.capabilityForType(current.PostType)
		if !ok {
			return Post{}, ErrInvalidInput
		}
		allowed, err := s.allowed(ctx, tenant, user, capability, "publish")
		if err != nil {
			return Post{}, err
		}
		if !allowed {
			return Post{}, ErrForbidden
		}
	}
	if normalized.Status == StatusArchived && current.Status != StatusArchived {
		if err := s.requireOwnerAction(ctx, tenant, user, current, "delete_own", "delete_others"); err != nil {
			return Post{}, err
		}
	}
	item, err := s.repository.Update(ctx, tenant, id, normalized)
	if err != nil {
		return Post{}, err
	}
	item.PermalinkPath, err = s.postPermalink(ctx, tenant, user, item)
	return item, err
}

func (s *Service) addPostPermalinks(ctx context.Context, tenant tenancy.TenantContext, user auth.User, items []Post) error {
	languages, err := s.activeLanguages(ctx, tenant, user)
	if err != nil {
		return err
	}
	settings, err := s.permalinkSettings(ctx, tenant)
	if err != nil {
		return err
	}
	segments := languageSegments(languages)
	for index := range items {
		definition, ok := s.postTypes.Type(items[index].PostType)
		if !ok {
			return ErrInvalidInput
		}
		path, ok := permalinkPath(items[index], definition, settings.Structure, segments)
		if !ok {
			return ErrInvalidInput
		}
		items[index].PermalinkPath = path
	}
	return nil
}

func (s *Service) postPermalink(ctx context.Context, tenant tenancy.TenantContext, user auth.User, item Post) (string, error) {
	languages, err := s.activeLanguages(ctx, tenant, user)
	if err != nil {
		return "", err
	}
	settings, err := s.permalinkSettings(ctx, tenant)
	if err != nil {
		return "", err
	}
	definition, ok := s.postTypes.Type(item.PostType)
	if !ok {
		return "", ErrInvalidInput
	}
	path, ok := permalinkPath(item, definition, settings.Structure, languageSegments(languages))
	if !ok {
		return "", ErrInvalidInput
	}
	return path, nil
}

func languageSegments(languages []LanguageOption) map[string]string {
	segments := make(map[string]string, len(languages))
	for _, language := range languages {
		segments[language.Locale] = language.PathSegment
	}
	return segments
}

func permalinkPath(item Post, definition PostTypeDefinition, structure string, segments map[string]string) (string, bool) {
	prefix := ""
	if item.Locale != item.PrimaryLocale {
		segment, ok := segments[item.Locale]
		if !ok {
			return "", false
		}
		prefix = "/" + segment
	}
	if definition.RewriteBase != "" {
		return prefix + "/" + definition.RewriteBase + "/" + item.Slug + "/", true
	}
	if structure == "" {
		return prefix + "/?p=" + item.ID, true
	}
	timestamp := item.CreatedAt.UTC()
	if item.PublishedAt != nil {
		timestamp = item.PublishedAt.UTC()
	}
	author := item.AuthorSlug
	if author == "" {
		author = item.AuthorUserID
	}
	category := item.PrimaryCategorySlug
	if category == "" {
		category = "uncategorized"
	}
	replacements := map[string]string{
		"%year%": fmt.Sprintf("%04d", timestamp.Year()), "%monthnum%": fmt.Sprintf("%02d", timestamp.Month()),
		"%day%": fmt.Sprintf("%02d", timestamp.Day()), "%hour%": fmt.Sprintf("%02d", timestamp.Hour()),
		"%minute%": fmt.Sprintf("%02d", timestamp.Minute()), "%second%": fmt.Sprintf("%02d", timestamp.Second()),
		"%post_id%": item.ID, "%postname%": item.Slug, "%category%": category, "%author%": author,
	}
	path := structure
	for token, value := range replacements {
		path = strings.ReplaceAll(path, token, value)
	}
	return prefix + "/" + strings.Trim(path, "/") + "/", true
}

func (s *Service) permalinkSettings(ctx context.Context, tenant tenancy.TenantContext) (PermalinkSettings, error) {
	if s.permalinks == nil {
		return PermalinkSettings{}, ErrInvalidInput
	}
	return s.permalinks.PostPermalinkSettings(ctx, tenant)
}

func (s *Service) EditorOptions(ctx context.Context, tenant tenancy.TenantContext, user auth.User, input EditorOptionsInput) (EditorOptions, error) {
	normalized, err := normalizeEditorOptionsInput(input)
	if err != nil {
		return EditorOptions{}, err
	}
	capability, ok := s.capabilityForType(normalized.PostType)
	if !ok {
		return EditorOptions{}, ErrInvalidInput
	}
	readOwn, err := s.allowed(ctx, tenant, user, capability, "read_own")
	if err != nil {
		return EditorOptions{}, err
	}
	readOthers, err := s.allowed(ctx, tenant, user, capability, "read_others")
	if err != nil {
		return EditorOptions{}, err
	}
	readPrivate, err := s.allowed(ctx, tenant, user, capability, "read_private")
	if err != nil {
		return EditorOptions{}, err
	}
	canCreate, err := s.allowed(ctx, tenant, user, capability, "create")
	if err != nil {
		return EditorOptions{}, err
	}
	if !readOwn && !readOthers && !canCreate {
		return EditorOptions{}, ErrForbidden
	}
	value, err := s.repository.EditorOptions(ctx, tenant, normalized, AccessFilter{
		UserID: user.ID, ReadOwn: readOwn, ReadOthers: readOthers, ReadUnpublished: readPrivate,
	})
	if err != nil {
		return EditorOptions{}, err
	}
	languages, err := s.activeLanguages(ctx, tenant, user)
	if err != nil {
		return EditorOptions{}, err
	}
	value.Languages = make([]LanguageOption, 0, len(languages))
	for _, language := range languages {
		value.Languages = append(value.Languages, LanguageOption{
			PackageKey: language.PackageKey, Name: language.Name, Locale: language.Locale, PathSegment: language.PathSegment,
		})
	}
	return value, nil
}

func (s *Service) requireActiveLocale(ctx context.Context, tenant tenancy.TenantContext, user auth.User, locale string) error {
	languages, err := s.activeLanguages(ctx, tenant, user)
	if err != nil {
		return err
	}
	for _, language := range languages {
		if language.Locale == locale {
			return nil
		}
	}
	return ErrInvalidInput
}

func (s *Service) activeLanguages(ctx context.Context, tenant tenancy.TenantContext, user auth.User) ([]LanguageOption, error) {
	if s.languages == nil {
		return nil, ErrInvalidInput
	}
	return s.languages.ActivePostLanguages(ctx, LanguageActor{
		UserID: user.ID, NetworkID: tenant.NetworkID, PlatformAdmin: user.PlatformAdmin,
		NetworkAdmin: user.NetworkRole == "administrator",
	}, LanguageScope{NetworkID: tenant.NetworkID, SiteID: tenant.SiteID})
}

func (s *Service) Delete(ctx context.Context, tenant tenancy.TenantContext, user auth.User, id, expectedRevision string) error {
	if !revisionPattern.MatchString(expectedRevision) {
		return ErrInvalidInput
	}
	current, err := s.repository.Get(ctx, tenant, id)
	if err != nil {
		return err
	}
	if err := s.requireOwnerAction(ctx, tenant, user, current, "delete_own", "delete_others"); err != nil {
		return err
	}
	return s.repository.DeleteArchived(ctx, tenant, id, expectedRevision)
}

func (s *Service) requireRead(ctx context.Context, tenant tenancy.TenantContext, user auth.User, item Post) error {
	if item.Status != StatusPublished || item.Visibility == VisibilityPrivate || item.PublishedAt == nil || item.PublishedAt.After(time.Now()) {
		capability, ok := s.capabilityForType(item.PostType)
		if !ok {
			return ErrInvalidInput
		}
		allowed, err := s.allowed(ctx, tenant, user, capability, "read_private")
		if err != nil {
			return err
		}
		if !allowed {
			return ErrForbidden
		}
	}
	return s.requireOwnerAction(ctx, tenant, user, item, "read_own", "read_others")
}

func (s *Service) requireOwnerAction(ctx context.Context, tenant tenancy.TenantContext, user auth.User, item Post, own, others roles.Action) error {
	action := others
	if item.AuthorUserID == user.ID {
		action = own
	}
	capability, ok := s.capabilityForType(item.PostType)
	if !ok {
		return ErrInvalidInput
	}
	allowed, err := s.allowed(ctx, tenant, user, capability, action)
	if err != nil {
		return err
	}
	if !allowed {
		return ErrForbidden
	}
	return nil
}

func (s *Service) allowed(ctx context.Context, tenant tenancy.TenantContext, user auth.User, capability string, action roles.Action) (bool, error) {
	return s.roles.Allowed(ctx, actor(user, tenant.NetworkID), roles.Scope{
		ScopeType: roles.ScopeSite, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID,
	}, capability, action)
}

func actor(user auth.User, networkID string) roles.Actor {
	return roles.Actor{
		UserID: user.ID, NetworkID: networkID, PlatformAdmin: user.PlatformAdmin,
		NetworkAdmin: user.NetworkRole == "administrator",
	}
}

func (s *Service) capabilityForType(postType string) (string, bool) {
	definition, ok := s.postType(postType)
	return definition.CapabilityKey, ok
}

func (s *Service) postType(key string) (PostTypeDefinition, bool) {
	if s.postTypes == nil {
		return PostTypeDefinition{}, false
	}
	return s.postTypes.Type(key)
}

func definitionSupportsAssignments(definition PostTypeDefinition, categoryIDs, tagIDs []string) bool {
	supported := make(map[string]bool, len(definition.Taxonomies))
	for _, taxonomy := range definition.Taxonomies {
		supported[taxonomy] = true
	}
	return (len(categoryIDs) == 0 || supported["category"]) && (len(tagIDs) == 0 || supported["tag"])
}

func (s *Service) ListTypes(ctx context.Context, tenant tenancy.TenantContext, user auth.User) ([]PostTypeDefinition, error) {
	if s.postTypes == nil {
		return nil, ErrInvalidInput
	}
	definitions := s.postTypes.Types()
	visible := make([]PostTypeDefinition, 0, len(definitions))
	for _, definition := range definitions {
		canReadOwn, err := s.allowed(ctx, tenant, user, definition.CapabilityKey, "read_own")
		if err != nil {
			return nil, err
		}
		canReadOthers, err := s.allowed(ctx, tenant, user, definition.CapabilityKey, "read_others")
		if err != nil {
			return nil, err
		}
		canCreate, err := s.allowed(ctx, tenant, user, definition.CapabilityKey, "create")
		if err != nil {
			return nil, err
		}
		if canReadOwn || canReadOthers || canCreate {
			visible = append(visible, definition)
		}
	}
	return visible, nil
}

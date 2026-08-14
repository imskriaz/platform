package taxonomy

import (
	"context"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/post"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

const capabilityTaxonomy = "core.taxonomy"

type Service struct {
	repository *Repository
	roles      *roles.Service
	postTypes  *post.PostTypeRegistry
}

func NewService(repository *Repository, roleService *roles.Service, postTypes *post.PostTypeRegistry) *Service {
	return &Service{repository: repository, roles: roleService, postTypes: postTypes}
}

func (s *Service) List(ctx context.Context, tenant tenancy.TenantContext, user auth.User, input ListInput) (Page, error) {
	if err := s.require(ctx, tenant, user, capabilityTaxonomy, "view"); err != nil {
		return Page{}, err
	}
	return s.repository.List(ctx, tenant, input)
}

func (s *Service) Get(ctx context.Context, tenant tenancy.TenantContext, user auth.User, id string) (Term, error) {
	if err := s.require(ctx, tenant, user, capabilityTaxonomy, "view"); err != nil {
		return Term{}, err
	}
	return s.repository.Get(ctx, tenant, id)
}

func (s *Service) Create(ctx context.Context, tenant tenancy.TenantContext, user auth.User, input CreateInput) (Term, error) {
	if err := s.require(ctx, tenant, user, capabilityTaxonomy, "manage"); err != nil {
		return Term{}, err
	}
	return s.repository.Create(ctx, tenant, input)
}

func (s *Service) Update(ctx context.Context, tenant tenancy.TenantContext, user auth.User, id string, input UpdateInput) (Term, error) {
	if err := s.require(ctx, tenant, user, capabilityTaxonomy, "manage"); err != nil {
		return Term{}, err
	}
	return s.repository.Update(ctx, tenant, id, input)
}

func (s *Service) Delete(ctx context.Context, tenant tenancy.TenantContext, user auth.User, id, revision string) error {
	if err := s.require(ctx, tenant, user, capabilityTaxonomy, "manage"); err != nil {
		return err
	}
	return s.repository.Delete(ctx, tenant, id, revision)
}

func (s *Service) Assignment(ctx context.Context, tenant tenancy.TenantContext, user auth.User, postID, taxonomy string) (Assignment, error) {
	if err := s.requirePostEdit(ctx, tenant, user, postID, taxonomy); err != nil {
		return Assignment{}, err
	}
	return s.repository.Assignment(ctx, tenant, postID, taxonomy)
}

func (s *Service) ReplaceAssignment(ctx context.Context, tenant tenancy.TenantContext, user auth.User, postID string, input ReplaceAssignmentInput) (Assignment, error) {
	if err := s.requirePostEdit(ctx, tenant, user, postID, input.Taxonomy); err != nil {
		return Assignment{}, err
	}
	return s.repository.ReplaceAssignment(ctx, tenant, postID, input)
}

func (s *Service) requirePostEdit(ctx context.Context, tenant tenancy.TenantContext, user auth.User, postID, taxonomy string) error {
	if !validTaxonomy(taxonomy) || s.postTypes == nil {
		return ErrInvalidInput
	}
	owner, err := s.repository.PostOwner(ctx, tenant, postID)
	if err != nil {
		return err
	}
	definition, ok := s.postTypes.Type(owner.PostType)
	if !ok || !supportsTaxonomy(definition.Taxonomies, taxonomy) {
		return ErrInvalidInput
	}
	action := roles.Action("edit_others")
	if owner.AuthorUserID == user.ID {
		action = "edit_own"
	}
	return s.require(ctx, tenant, user, definition.CapabilityKey, action)
}

func supportsTaxonomy(values []string, taxonomy string) bool {
	for _, value := range values {
		if value == taxonomy {
			return true
		}
	}
	return false
}

func (s *Service) require(ctx context.Context, tenant tenancy.TenantContext, user auth.User, capability string, action roles.Action) error {
	allowed, err := s.roles.Allowed(ctx, roles.Actor{
		UserID: user.ID, NetworkID: tenant.NetworkID, PlatformAdmin: user.PlatformAdmin,
		NetworkAdmin: user.NetworkRole == "administrator",
	}, roles.Scope{ScopeType: roles.ScopeSite, NetworkID: tenant.NetworkID, SiteID: tenant.SiteID}, capability, action)
	if err != nil {
		return err
	}
	if !allowed {
		return ErrForbidden
	}
	return nil
}

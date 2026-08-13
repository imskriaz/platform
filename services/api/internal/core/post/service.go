package post

import (
	"context"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

type Service struct {
	repository *Repository
	roles      *roles.Service
}

func NewService(repository *Repository, roleService *roles.Service) *Service {
	return &Service{repository: repository, roles: roleService}
}

func (s *Service) ListAdmin(ctx context.Context, tenant tenancy.TenantContext, user auth.User, input ListInput) (Page, error) {
	capability := capabilityForType(input.PostType)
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
	return s.repository.ListAdmin(ctx, tenant, input, AccessFilter{
		UserID: user.ID, ReadOwn: readOwn, ReadOthers: readOthers, ReadUnpublished: readPrivate,
	})
}

func (s *Service) Get(ctx context.Context, tenant tenancy.TenantContext, user auth.User, id string) (Post, error) {
	item, err := s.repository.Get(ctx, tenant, id)
	if err != nil {
		return Post{}, err
	}
	if err := s.requireRead(ctx, tenant, user, item); err != nil {
		return Post{}, err
	}
	return item, nil
}

func (s *Service) Create(ctx context.Context, tenant tenancy.TenantContext, user auth.User, input CreateInput) (Post, error) {
	normalized, err := normalizeCreateInput(input)
	if err != nil {
		return Post{}, err
	}
	allowed, err := s.allowed(ctx, tenant, user, capabilityForType(normalized.PostType), "create")
	if err != nil {
		return Post{}, err
	}
	if !allowed {
		return Post{}, ErrForbidden
	}
	return s.repository.Create(ctx, tenant, user.ID, normalized)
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
	if normalized.Status == StatusPublished && current.Status != StatusPublished {
		allowed, err := s.allowed(ctx, tenant, user, capabilityForType(current.PostType), "publish")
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
	return s.repository.Update(ctx, tenant, id, normalized)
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
	if item.Status != StatusPublished {
		allowed, err := s.allowed(ctx, tenant, user, capabilityForType(item.PostType), "read_private")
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
	allowed, err := s.allowed(ctx, tenant, user, capabilityForType(item.PostType), action)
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

func capabilityForType(postType string) string {
	if postType == TypePage {
		return "core.pages"
	}
	return "core.posts"
}

package authz

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/alumnicommons/platform/services/api/internal/apicontract"
	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ContextService struct {
	pool *pgxpool.Pool
}

func NewContextService(pool *pgxpool.Pool) *ContextService {
	return &ContextService{pool: pool}
}

func (s *ContextService) Get(ctx context.Context, tenant tenancy.TenantContext, principal Principal) (apicontract.AdminContext, error) {
	if s == nil || s.pool == nil {
		return apicontract.AdminContext{}, ErrAuthUnavailable
	}
	if !principal.Authenticated() || principal.AccountID != tenant.AccountID {
		return apicontract.AdminContext{}, ErrInvalidToken
	}

	var permissionKeys []string
	err := tenancy.ExecInTenantTx(ctx, s.pool, tenant, func(tx pgx.Tx) error {
		var err error
		permissionKeys, err = dbgen.New(tx).ListPermissionKeys(ctx)
		return err
	})
	if err != nil {
		if errors.Is(err, tenancy.ErrDatabaseUnavailable) {
			return apicontract.AdminContext{}, ErrAuthUnavailable
		}
		return apicontract.AdminContext{}, fmt.Errorf("%w: load capability catalogue: %v", ErrAuthUnavailable, err)
	}
	return BuildAdminContext(tenant, principal, permissionKeys), nil
}

func BuildAdminContext(tenant tenancy.TenantContext, principal Principal, permissionKeys []string) apicontract.AdminContext {
	scopes := availableAdminScopes(tenant, principal)
	capabilitySet := make(map[string]struct{}, len(permissionKeys))
	for _, permissionKey := range permissionKeys {
		if !validCapability(permissionKey) {
			continue
		}
		for _, scope := range scopes {
			siteID := ""
			if scope.Type == apicontract.AdminScopeTypeSite {
				siteID = tenant.SiteID
			}
			if principal.HasCapability(permissionKey, Scope(scope.Type), siteID) {
				capabilitySet[permissionKey] = struct{}{}
				break
			}
		}
	}

	capabilities := make([]string, 0, len(capabilitySet))
	for capability := range capabilitySet {
		capabilities = append(capabilities, capability)
	}
	sort.Strings(capabilities)
	return apicontract.AdminContext{
		AccountID:    principal.AccountID,
		Capabilities: capabilities,
		Scopes:       scopes,
	}
}

func availableAdminScopes(tenant tenancy.TenantContext, principal Principal) []apicontract.AdminScope {
	scopes := make([]apicontract.AdminScope, 0, 3)
	if principal.canUseScope(ScopePlatform, "") {
		scopes = append(scopes, apicontract.AdminScope{
			Type: apicontract.AdminScopeTypePlatform, Label: "Platform", Href: "/admin",
		})
	}
	if principal.canUseScope(ScopeNetwork, "") {
		label := tenant.TenantName
		if label == "" {
			label = "Network"
		}
		scopes = append(scopes, apicontract.AdminScope{
			Type: apicontract.AdminScopeTypeNetwork, ID: apicontract.NewOptString(tenant.NetworkID), Label: label,
			Href: "/admin",
		})
	}
	if principal.canUseScope(ScopeSite, tenant.SiteID) {
		label := tenant.SiteName
		if label == "" {
			label = "Site"
		}
		scopes = append(scopes, apicontract.AdminScope{
			Type: apicontract.AdminScopeTypeSite, ID: apicontract.NewOptString(tenant.SiteID), Label: label,
			Href: "/admin",
		})
	}
	return scopes
}

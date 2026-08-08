package authz

import (
	"errors"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
)

const PrincipalLocalKey = "authz.principal"

var (
	ErrMissingCredentials = errors.New("authentication is required")
	ErrInvalidToken       = errors.New("bearer token is invalid or expired")
	ErrForbidden          = errors.New("the authenticated account is not authorized")
	ErrAuthUnavailable    = errors.New("authentication service is unavailable")
)

type Scope string

const (
	ScopePlatform Scope = "platform"
	ScopeNetwork  Scope = "network"
	ScopeSite     Scope = "site"
)

type PermissionSet struct {
	Grants []string `json:"grants,omitempty"`
	Denies []string `json:"denies,omitempty"`
}

type Principal struct {
	AccountID        string `json:"account_id"`
	SessionID        string `json:"session_id"`
	SessionScope     Scope  `json:"session_scope"`
	SessionNetworkID string `json:"session_network_id,omitempty"`
	SessionSiteID    string `json:"session_site_id,omitempty"`
	PlatformAccess   bool   `json:"platform_access"`
	NetworkAccess    bool   `json:"network_access"`
	// MemberAccess is the user access level: an active membership in the
	// resolved Network, independent of any assigned role. Anonymous requests
	// are the guest level.
	MemberAccess bool                     `json:"member_access"`
	SiteAccess   map[string]bool          `json:"site_access,omitempty"`
	Platform     PermissionSet            `json:"platform_permissions"`
	Network      PermissionSet            `json:"network_permissions"`
	Sites        map[string]PermissionSet `json:"site_permissions,omitempty"`
}

func (p Principal) Authenticated() bool {
	return p.AccountID != "" && p.SessionID != ""
}

func (p Principal) HasCapability(capability string, scope Scope, siteID string) bool {
	if !p.Authenticated() || !validCapability(capability) || !p.canUseScope(scope, siteID) {
		return false
	}
	sets := []PermissionSet{p.Platform}
	if scope == ScopeNetwork || scope == ScopeSite {
		sets = append(sets, p.Network)
	}
	if scope == ScopeSite {
		sets = append(sets, p.Sites[siteID])
	}
	for _, set := range sets {
		if matchesAny(set.Denies, capability) {
			return false
		}
	}
	for _, set := range sets {
		if matchesAny(set.Grants, capability) {
			return true
		}
	}
	return false
}

func (p Principal) canUseScope(scope Scope, siteID string) bool {
	if !sessionAllowsScope(p, scope, siteID) {
		return false
	}
	switch scope {
	case ScopePlatform:
		return p.PlatformAccess
	case ScopeNetwork:
		return p.PlatformAccess || p.NetworkAccess
	case ScopeSite:
		return siteID != "" && (p.PlatformAccess || p.NetworkAccess || p.SiteAccess[siteID])
	default:
		return false
	}
}

func sessionAllowsScope(p Principal, scope Scope, siteID string) bool {
	switch p.SessionScope {
	case ScopePlatform:
		return true
	case ScopeNetwork:
		return scope != ScopePlatform
	case ScopeSite:
		return scope == ScopeSite && siteID != "" && siteID == p.SessionSiteID
	default:
		return false
	}
}

// ApplyAdminScope returns a copied tenant context. Callers must replace the
// Fiber local with the return value; authentication never mutates shared state.
func ApplyAdminScope(tenant tenancy.TenantContext, principal Principal, scope Scope) (tenancy.TenantContext, error) {
	if !principal.Authenticated() {
		return tenancy.TenantContext{}, ErrMissingCredentials
	}
	if principal.SessionNetworkID != "" && principal.SessionNetworkID != tenant.NetworkID {
		return tenancy.TenantContext{}, ErrForbidden
	}
	if !principal.canUseScope(scope, tenant.SiteID) {
		return tenancy.TenantContext{}, ErrForbidden
	}
	tenant.AccountID = principal.AccountID
	tenant.Scope = string(scope)
	return tenant, nil
}

func permissionMatches(granted, required string) bool {
	if granted == "*" || granted == required {
		return true
	}
	if strings.HasSuffix(granted, ".*") {
		prefix := strings.TrimSuffix(granted, "*")
		return strings.HasPrefix(required, prefix) && len(required) > len(prefix)
	}
	return false
}

func matchesAny(values []string, required string) bool {
	for _, value := range values {
		if permissionMatches(value, required) {
			return true
		}
	}
	return false
}

func validCapability(value string) bool {
	if value == "" || strings.TrimSpace(value) != value || strings.Contains(value, "*") {
		return false
	}
	for _, r := range value {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '.' || r == '_' || r == '-' {
			continue
		}
		return false
	}
	return true
}

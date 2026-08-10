package authz

// Permission keys are the stable route-to-catalog contract. They are seeded
// into permission_catalog by db/seeds and enforced by RequireCapability; this
// is the only declared list used by route registration.
const (
	PermissionPlatformManage        = "platform.manage"
	PermissionNetworkManage         = "network.manage"
	PermissionSiteManage            = "site.manage"
	PermissionProfilePlatformManage = "profile.platform.manage"
	PermissionProfileNetworkManage  = "profile.network.manage"
	PermissionCMSManage             = "cms.manage"
	PermissionCMSModerate           = "cms.moderate"
	PermissionModulesApprove        = "modules.approve"
	PermissionModulesManage         = "modules.manage"
	PermissionAuditRead             = "audit.read"
	PermissionMembersManage         = "members.manage"
	PermissionRolesManage           = "roles.manage"
	PermissionDashboardRead         = "admin.dashboard.read"
	PermissionSitesRead             = "admin.sites.read"
	PermissionContentRead           = "cms.content.read"
	PermissionContentCreate         = "cms.content.create"
	PermissionContentUpdate         = "cms.content.update"
	PermissionAdminModulesRead      = "admin.modules.read"
	PermissionAdminModulesManage    = "admin.modules.manage"
	PermissionAdminAuditRead        = "admin.audit.read"
	PermissionAdminDatabaseRead     = "admin.database.read"
	PermissionAdminDatabaseManage   = "admin.database.manage"
)

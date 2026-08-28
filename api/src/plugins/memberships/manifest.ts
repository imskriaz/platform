import type { PluginManifest } from '../../core/plugins/types.ts';
import type { RoleCapabilityContribution } from '../../core/roles/types.ts';

export const membershipsManifest = Object.freeze({
  key: 'memberships',
  name: 'Memberships',
  summary: 'Manage Network member plans, eligibility, roles, and feature entitlements.',
  author: 'Platform Core Team',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: Object.freeze(['network'] as const),
  dependencies: Object.freeze([]),
  translation: Object.freeze({ textDomain: 'memberships', sourceRoots: Object.freeze(['src']) }),
} satisfies PluginManifest);

export const membershipsRoleContribution = Object.freeze({
  owner: 'memberships',
  groups: Object.freeze([{
    key: 'memberships.management',
    name: 'Memberships',
    description: 'User membership plans and lifecycle management.',
    order: 160,
  }]),
  capabilities: Object.freeze([{
    key: 'memberships.management',
    groupKey: 'memberships.management',
    name: 'Memberships',
    description: 'View and manage user membership plans and memberships.',
    scopes: Object.freeze(['network'] as const),
    actions: Object.freeze([
      { key: 'view', name: 'View', order: 0 },
      { key: 'manage_plans', name: 'Manage plans', order: 1 },
      { key: 'manage_memberships', name: 'Manage memberships', order: 2 },
    ]),
  }]),
} satisfies RoleCapabilityContribution);

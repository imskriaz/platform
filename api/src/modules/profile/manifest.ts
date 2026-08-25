import type { PackageManifest } from '../../core/admin-roles-packages/types.ts';
import type { RoleCapabilityContribution } from '../../core/roles/types.ts';

export const profileManifest = Object.freeze({
  key: 'profile',
  type: 'module',
  name: 'Profiles',
  summary: 'Manage member profiles, reusable profile fields, and member types.',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: Object.freeze(['platform', 'network'] as const),
  dependencies: Object.freeze([]),
} satisfies PackageManifest);

export const profileRoleContribution = Object.freeze({
  owner: 'profile',
  groups: Object.freeze([{
    key: 'profile.management',
    name: 'Profiles',
    description: 'Member profiles, fields, and types.',
    order: 150,
  }]),
  capabilities: Object.freeze([
    {
      key: 'profile.profiles',
      groupKey: 'profile.management',
      name: 'Profiles',
      description: 'View and maintain personal profiles.',
      scopes: Object.freeze(['site'] as const),
      actions: Object.freeze([
        { key: 'view', name: 'View', order: 0 },
        { key: 'edit_own', name: 'Edit own', order: 1 },
        { key: 'edit_others', name: 'Edit others', order: 2 },
      ]),
      defaults: Object.freeze({ user: Object.freeze(['view', 'edit_own'] as const) }),
    },
    {
      key: 'profile.fields',
      groupKey: 'profile.management',
      name: 'Fields',
      description: 'Manage reusable field definitions for member profiles.',
      scopes: Object.freeze(['platform', 'network'] as const),
      actions: Object.freeze([
        { key: 'view', name: 'View', order: 0 },
        { key: 'manage', name: 'Manage', order: 1 },
      ]),
    },
    {
      key: 'profile.types',
      groupKey: 'profile.management',
      name: 'Types',
      description: 'Classify Network members and manage eligibility inputs.',
      scopes: Object.freeze(['platform', 'network'] as const),
      actions: Object.freeze([
        { key: 'view', name: 'View', order: 0 },
        { key: 'manage', name: 'Manage', order: 1 },
        { key: 'assign', name: 'Assign', order: 2 },
      ]),
    },
  ]),
} satisfies RoleCapabilityContribution);

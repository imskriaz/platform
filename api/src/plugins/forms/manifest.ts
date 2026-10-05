import type { PluginManifest } from '../../core/plugins/types.ts';
import type { RoleCapabilityContribution } from '../../core/roles/types.ts';

export const formsManifest = Object.freeze({
  key: 'forms',
  name: 'Forms',
  summary: 'Create structured forms and collect immutable submissions.',
  author: 'Platform Core Team',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: Object.freeze(['network', 'site'] as const),
  dependencies: Object.freeze([]),
  translation: Object.freeze({ textDomain: 'forms', sourceRoots: Object.freeze(['src']) }),
} satisfies PluginManifest);

export const formsRoleContribution = Object.freeze({
  owner: 'forms',
  groups: Object.freeze([
    {
      key: 'forms.content',
      name: 'Forms',
      description: 'Form definitions and immutable submissions.',
      order: 150,
    },
  ]),
  capabilities: Object.freeze([
    {
      key: 'forms.definitions',
      groupKey: 'forms.content',
      name: 'Forms',
      description: 'Create, edit, publish, and archive forms.',
      scopes: Object.freeze(['site'] as const),
      actions: Object.freeze([
        { key: 'view', name: 'View', order: 0 },
        { key: 'create', name: 'Create', order: 1 },
        { key: 'edit', name: 'Edit', order: 2 },
        { key: 'publish', name: 'Publish', order: 3 },
        { key: 'archive', name: 'Archive', order: 4 },
      ]),
    },
    {
      key: 'forms.submissions',
      groupKey: 'forms.content',
      name: 'Form submissions',
      description: 'View immutable form submissions.',
      scopes: Object.freeze(['site'] as const),
      actions: Object.freeze([
        { key: 'view', name: 'View', order: 0 },
        { key: 'redact', name: 'Redact', order: 1 },
      ]),
    },
  ]),
} satisfies RoleCapabilityContribution);

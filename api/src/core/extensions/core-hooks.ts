import type {
  ActiveLanguage,
  ListAccessibleNetworksQuery,
  ListUsersQuery,
  AdminTerm,
  AdminTermPage,
  AuthUser,
  FieldGroupPage,
  NetworkAccessPage,
  Notification,
  NotificationPage,
  Post,
  PostEditorOptions,
  PostTypeDefinitionPage,
  PublishedPostPage,
  SitePermalinkSettings,
  SiteSettings,
  NetworkSettings,
  UserPage,
  AdminPlugin,
  AdminPluginPage,
  AdminPluginListQuery,
  UpdateAdminPluginStateInput,
  AdminTheme,
  AdminThemePage,
  AdminThemeListQuery,
  UpdateAdminThemeStateInput,
  AdminLanguage,
  AdminLanguagePage,
  AdminLanguageListQuery,
  UpdateAdminLanguageStateInput,
  BlockTree,
  BlockTypePage,
  ReplaceBlocks,
} from '@alumnicommons/api-client';
import type {
  FieldAudienceContext,
  FieldConditionImpact,
  FieldDefinition,
  EffectiveFieldState,
  FieldScalarValue,
  FieldSchemaDefinition,
  FieldSource,
  FieldSourceRecord,
  FieldValue,
  FieldValueMap,
  FieldSubmissionAnswer,
  NormalizedFieldSubmissionAnswer,
  FieldRuntimeContext,
} from '@alumnicommons/field';
import type { NotificationListInput } from '../notifications/types.ts';
import type { SendNotificationInput } from '../channels/types.ts';
import type { PublicPostListInput } from '../posts/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { UserDirectoryActor } from '../users/service.ts';
import type { NetworkActor } from '../networks/repository.ts';
import type { ListFieldGroupsQuery } from '@alumnicommons/api-client';
import type { AdminPostListInput, AdminPostPage, AdminTermListInput, EditorOptionsInput } from '../admin-content/types.ts';
import type {
  AdminComment,
  CommentActor,
  CommentPage,
  PublicCommentListInput,
  SubmitCommentInput,
} from '../comments/types.ts';
import type { FeaturedMedia, NormalizedFeaturedMediaInput } from '../featured-media/types.ts';
import type { RoleActor } from '../roles/types.ts';
import type { AdminRequestContext, AdminScope } from '../admin-control/types.ts';
import type {
  SettingsTenant,
  UpdateNetworkSettingsInput,
  UpdateSitePermalinkSettingsInput,
  UpdateSiteSettingsInput,
} from '../settings/types.ts';
import { Hooks, type HookScope } from './hooks.ts';

export type CoreFilterDefinitions = {
  'core.field.schema.before_validate': {
    value: FieldSchemaDefinition;
    args: readonly [context: CoreFieldContext];
  };
  'core.field.values.before_validate': {
    value: readonly FieldSubmissionAnswer[];
    args: readonly [schema: FieldSchemaDefinition, context: CoreFieldContext];
  };
  'core.field.conditions.evaluate': {
    value: readonly FieldConditionImpact[];
    args: readonly [field: FieldDefinition, values: FieldValueMap, context: CoreFieldContext];
  };
  'core.field.source.records': {
    value: readonly FieldSourceRecord[];
    args: readonly [source: FieldSource, context: CoreFieldContext];
  };
  'core.field.state.resolve': {
    value: EffectiveFieldState;
    args: readonly [field: FieldDefinition, values: FieldValueMap, audience: FieldAudienceContext, context: CoreFieldContext];
  };
  'core.field.default.resolve': {
    value: FieldValue | undefined;
    args: readonly [field: FieldDefinition, values: FieldValueMap, records: readonly FieldSourceRecord[], context: CoreFieldContext];
  };
  'core.field.autofill.resolve': {
    value: Readonly<Record<string, FieldScalarValue>>;
    args: readonly [field: FieldDefinition, record: FieldSourceRecord, context: CoreFieldContext];
  };
  'core.posts.public.list': {
    value: PublishedPostPage;
    args: readonly [tenant: TenantContext, input: PublicPostListInput];
  };
  'core.notifications.inbox.list': {
    value: NotificationPage;
    args: readonly [tenant: TenantContext, principal: AuthUser, input: NotificationListInput];
  };
  'core.notifications.delivery.before_enqueue': {
    value: SendNotificationInput;
    args: readonly [tenant: TenantContext];
  };
  'core.users.list': {
    value: UserPage;
    args: readonly [tenant: TenantContext, actor: UserDirectoryActor, input: ListUsersQuery];
  };
  'core.networks.list': {
    value: NetworkAccessPage;
    args: readonly [tenant: TenantContext, actor: NetworkActor, input: ListAccessibleNetworksQuery];
  };
  'core.field.list': {
    value: FieldGroupPage;
    args: readonly [tenant: TenantContext, input: ListFieldGroupsQuery];
  };
  'core.languages.list': {
    value: ActiveLanguage[];
    args: readonly [tenant: TenantContext];
  };
  'core.admin.posts.list': {
    value: AdminPostPage;
    args: readonly [tenant: TenantContext, actor: RoleActor, input: AdminPostListInput];
  };
  'core.admin.posts.get': {
    value: AdminPostPage['items'][number];
    args: readonly [tenant: TenantContext, actor: RoleActor, postId: string];
  };
  'core.admin.posts.editor_options': {
    value: PostEditorOptions;
    args: readonly [tenant: TenantContext, actor: RoleActor, input: EditorOptionsInput];
  };
  'core.admin.posts.types': {
    value: PostTypeDefinitionPage;
    args: readonly [tenant: TenantContext, actor: RoleActor];
  };
  'core.post_type.list': {
    value: PostTypeDefinitionPage;
    args: readonly [tenant: TenantContext, actor: RoleActor];
  };
  'core.block.types': {
    value: BlockTypePage;
    args: readonly [];
  };
  'core.block.tree': {
    value: BlockTree;
    args: readonly [tenant: TenantContext, actor: RoleActor, postId: string, postType: string];
  };
  'core.block.before_validate': {
    value: ReplaceBlocks;
    args: readonly [tenant: TenantContext, actor: RoleActor, postId: string, postType: string];
  };
  'core.block.before_save': {
    value: ReplaceBlocks;
    args: readonly [tenant: TenantContext, actor: RoleActor, postId: string, postType: string];
  };
  'core.block.render': {
    value: BlockTree;
    args: readonly [tenant: TenantContext, postId: string];
  };
  'core.admin.terms.list': {
    value: AdminTermPage;
    args: readonly [tenant: TenantContext, actor: RoleActor, input: AdminTermListInput];
  };
  'core.comments.public.list': {
    value: CommentPage;
    args: readonly [tenant: TenantContext, postId: string, input: PublicCommentListInput];
  };
  'core.comments.before_submit': {
    value: SubmitCommentInput;
    args: readonly [tenant: TenantContext, actor: CommentActor, postId: string];
  };
  'core.featured_media.get': {
    value: FeaturedMedia | null;
    args: readonly [tenant: TenantContext, actor: RoleActor, postId: string];
  };
  'core.featured_media.before_save': {
    value: NormalizedFeaturedMediaInput;
    args: readonly [tenant: TenantContext, actor: RoleActor, postId: string];
  };
  'core.plugins.list': {
    value: AdminPluginPage;
    args: readonly [context: AdminRequestContext, scope: AdminScope, query: AdminPluginListQuery];
  };
  'core.plugins.get': {
    value: AdminPlugin;
    args: readonly [context: AdminRequestContext, scope: AdminScope, key: string];
  };
  'core.plugins.state.before_update': {
    value: UpdateAdminPluginStateInput;
    args: readonly [context: AdminRequestContext, scope: AdminScope, key: string];
  };
  'core.themes.list': { value: AdminThemePage; args: readonly [context: AdminRequestContext, scope: AdminScope, query: AdminThemeListQuery] };
  'core.themes.get': { value: AdminTheme; args: readonly [context: AdminRequestContext, scope: AdminScope, key: string] };
  'core.themes.state.before_update': { value: UpdateAdminThemeStateInput; args: readonly [context: AdminRequestContext, scope: AdminScope, key: string] };
  'core.languages.admin_list': { value: AdminLanguagePage; args: readonly [context: AdminRequestContext, scope: AdminScope, query: AdminLanguageListQuery] };
  'core.languages.admin_get': { value: AdminLanguage; args: readonly [context: AdminRequestContext, scope: AdminScope, key: string] };
  'core.languages.state.before_update': { value: UpdateAdminLanguageStateInput; args: readonly [context: AdminRequestContext, scope: AdminScope, key: string] };
  'core.settings.network.get': {
    value: NetworkSettings;
    args: readonly [tenant: SettingsTenant];
  };
  'core.settings.site.get': {
    value: SiteSettings;
    args: readonly [tenant: SettingsTenant];
  };
  'core.settings.permalinks.get': {
    value: SitePermalinkSettings;
    args: readonly [tenant: SettingsTenant];
  };
};

export type CoreActionDefinitions = {
  'core.field.schema.validated': readonly [schema: FieldSchemaDefinition, context: CoreFieldContext];
  'core.field.values.validated': readonly [schema: FieldSchemaDefinition, values: readonly NormalizedFieldSubmissionAnswer[], context: CoreFieldContext];
  'core.notifications.inbox.state_changed': readonly [
    tenant: TenantContext,
    principal: AuthUser,
    notificationId: string,
    status: Notification['status'],
  ];
  'core.users.listed': readonly [tenant: TenantContext, actor: UserDirectoryActor, result: UserPage];
  'core.networks.listed': readonly [tenant: TenantContext, actor: NetworkActor, result: NetworkAccessPage];
  'core.field.listed': readonly [tenant: TenantContext, result: FieldGroupPage];
  'core.languages.listed': readonly [tenant: TenantContext, result: readonly ActiveLanguage[]];
  'core.posts.created': readonly [tenant: TenantContext, actor: RoleActor, post: Post];
  'core.posts.updated': readonly [tenant: TenantContext, actor: RoleActor, post: Post];
  'core.posts.deleted': readonly [tenant: TenantContext, actor: RoleActor, postId: string];
  'core.taxonomy.created': readonly [tenant: TenantContext, actor: RoleActor, term: AdminTerm];
  'core.taxonomy.updated': readonly [tenant: TenantContext, actor: RoleActor, term: AdminTerm];
  'core.taxonomy.deleted': readonly [tenant: TenantContext, actor: RoleActor, termId: string];
  'core.comments.submitted': readonly [tenant: TenantContext, actor: CommentActor, comment: AdminComment];
  'core.comments.updated': readonly [tenant: TenantContext, actor: CommentActor, comment: AdminComment];
  'core.comments.moderated': readonly [tenant: TenantContext, actor: RoleActor, comment: AdminComment];
  'core.comments.deleted': readonly [tenant: TenantContext, actor: RoleActor, commentId: string];
  'core.featured_media.saved': readonly [tenant: TenantContext, actor: RoleActor, media: FeaturedMedia];
  'core.featured_media.deleted': readonly [tenant: TenantContext, actor: RoleActor, postId: string];
  'core.settings.network.updated': readonly [tenant: SettingsTenant, input: UpdateNetworkSettingsInput, result: NetworkSettings];
  'core.settings.site.updated': readonly [tenant: SettingsTenant, input: UpdateSiteSettingsInput, result: SiteSettings];
  'core.settings.permalinks.updated': readonly [tenant: SettingsTenant, input: UpdateSitePermalinkSettingsInput, result: SitePermalinkSettings];
  'core.plugins.state.updated': readonly [context: AdminRequestContext, scope: AdminScope, key: string, result: AdminPlugin];
  'core.themes.state.updated': readonly [context: AdminRequestContext, scope: AdminScope, key: string, result: AdminTheme];
  'core.languages.state.updated': readonly [context: AdminRequestContext, scope: AdminScope, key: string, result: AdminLanguage];
  'core.block.validated': readonly [tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks];
  'core.block.saved': readonly [tenant: TenantContext, actor: RoleActor, postId: string, result: BlockTree];
};

export type CoreFieldContext = FieldRuntimeContext & { tenant?: TenantContext };

export type CoreHooks = HookScope<CoreActionDefinitions, CoreFilterDefinitions>;
export type RegisterCoreHooks = (hooks: CoreHooks) => void;
/** A compiled Plugin registration with an explicit ownership boundary. */
export type CoreHookRegistration = Readonly<{
  owner: string;
  register: RegisterCoreHooks;
}>;

const CORE_HOOK_NAMES = Object.freeze([
  'core.posts.public.list',
  'core.field.schema.before_validate',
  'core.field.values.before_validate',
  'core.field.conditions.evaluate',
  'core.field.source.records',
  'core.field.state.resolve',
  'core.field.default.resolve',
  'core.field.autofill.resolve',
  'core.field.schema.validated',
  'core.field.values.validated',
  'core.notifications.inbox.list',
  'core.notifications.delivery.before_enqueue',
  'core.notifications.inbox.state_changed',
  'core.users.list',
  'core.networks.list',
  'core.field.list',
  'core.languages.list',
  'core.admin.posts.list',
  'core.admin.posts.get',
  'core.admin.posts.editor_options',
  'core.admin.posts.types',
  'core.post_type.list',
  'core.block.types',
  'core.block.tree',
  'core.block.before_validate',
  'core.block.before_save',
  'core.block.render',
  'core.admin.terms.list',
  'core.comments.public.list',
  'core.comments.before_submit',
  'core.featured_media.get',
  'core.featured_media.before_save',
  'core.plugins.list',
  'core.plugins.get',
  'core.plugins.state.before_update',
  'core.themes.list',
  'core.themes.get',
  'core.themes.state.before_update',
  'core.languages.admin_list',
  'core.languages.admin_get',
  'core.languages.state.before_update',
  'core.settings.network.get',
  'core.settings.site.get',
  'core.settings.permalinks.get',
  'core.users.listed',
  'core.networks.listed',
  'core.field.listed',
  'core.languages.listed',
  'core.posts.created',
  'core.posts.updated',
  'core.posts.deleted',
  'core.taxonomy.created',
  'core.taxonomy.updated',
  'core.taxonomy.deleted',
  'core.comments.submitted',
  'core.comments.updated',
  'core.comments.moderated',
  'core.comments.deleted',
  'core.featured_media.saved',
  'core.featured_media.deleted',
  'core.settings.network.updated',
  'core.settings.site.updated',
  'core.settings.permalinks.updated',
  'core.plugins.state.updated',
  'core.themes.state.updated',
  'core.languages.state.updated',
  'core.block.validated',
  'core.block.saved',
] as const satisfies readonly (keyof CoreActionDefinitions | keyof CoreFilterDefinitions)[]);

export function createCoreHooks(
  registrations: readonly (RegisterCoreHooks | CoreHookRegistration)[] = [],
): CoreHooks {
  const registry = new Hooks<CoreActionDefinitions, CoreFilterDefinitions>();
  const hooks = registry.scope({
    owner: 'core',
    prefix: 'core.',
    names: CORE_HOOK_NAMES,
  });
  for (const registration of registrations) {
    if (typeof registration === 'function') {
      registration(hooks);
      continue;
    }
    if (!/^[a-z][a-z0-9-]{0,63}$/u.test(registration.owner)) {
      throw new TypeError('Core hook registration owner must be a valid Plugin key.');
    }
    const scopedHooks = registry.scope({
      owner: `plugin:${registration.owner}`,
      prefix: 'core.',
      names: CORE_HOOK_NAMES,
    });
    registration.register(scopedHooks);
  }
  registry.freeze();
  return hooks;
}

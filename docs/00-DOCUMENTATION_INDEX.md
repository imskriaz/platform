# Platform documentation index

Read [pending tasks](../pending_log.md), [verified observations](../PROJECT_LOG.md)
and [repository rules](../AGENTS.md) first, then only the owning guides below.
Contracts have one authority; detailed completed history stays in Git.

## Authorities

| Subject | Guide |
| --- | --- |
| Engineering and verification | [Engineering rules](28-ENGINEERING_RULES.md) |
| Priorities and module acceptance | [Roadmap](09-ROADMAP.md) |
| Setup, runtime and recovery | [Operations](10-OPERATIONS.md) |
| Architecture decision | [Node/extension audit](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md) |
| Cutover and release gates | [Cutover plan](26-NODE_REACT_CUTOVER_PLAN.md) |
| Core/shared/Plugin placement | [Package boundaries](27-CORE_AND_SHARED_PACKAGES.md) |
| Extension lifecycle and SDK | [Framework](16-EXTENSION_FRAMEWORK.md) |
| Authoring extensions | [Plugins](19-PLUGIN_DEVELOPMENT.md), [Themes](20-THEME_DEVELOPMENT.md), [Languages](21-LANGUAGE_DEVELOPMENT.md) |
| Extension compliance | [Compliance audit](22-EXTENSION_COMPLIANCE_AUDIT.md) |
| UI composition and acceptance | [UI rules](15-UI_EXPERIENCE_RULESET.md), [UI audit](18-UI_AUDIT.md), [Admin acceptance](31-ADMIN_UI_ACCEPTANCE.md) |
| Admin UI control inventory | [Admin UI inventory](37-ADMIN_UI_INVENTORY.md) |
| Site settings | [Settings parity](16-SITE_SETTINGS_PARITY.md) |
| Pages, blocks and Theme authoring | [Block editor](17-BLOCK_EDITOR_PROJECT.md) |
| Forms and required Core delivery | [Forms plan](29-FORM_BUILDER_PLAN.md#forms-and-core-completion-sequence); [UI polish plan](36-FORM_BUILDER_UI_POLISH_PLAN.md) |
| Forms package extraction context | [Handover](FORM_PACKAGE_HANDOVER.md); contracts remain in package/Forms guides |
| Shared builder and library decisions | [Builder plan](34-BUILDER_LIBRARY_EVALUATION_PLAN.md) |
| Tenancy, queries and recovery | [Tenancy/performance audit](30-TENANCY_PERFORMANCE_BUG_AUDIT_PLAN.md) |
| Repository remediation | [Full audit](32-FULL_CODE_AUDIT_AND_REMEDIATION_PLAN.md) |
| Setup and developer readiness | [Readiness audit](24-PROJECT_READINESS_AUDIT.md) |
| Codex tooling and measured adoption | [Developer workflow](33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md) |
| Community ownership and dependencies | [Community](23-COMMUNITY_PLATFORM.md) |
| Core/Forms/community parity; Forums excluded | [Delivery plan](35-COMMUNITY_PARITY_DELIVERY_PLAN.md) |
| Later mobile client | [Mobile](18-MOBILE_CLIENT.md) |
| Frontend prototype brief | [Design brief](../.superdesign/PLATFORM_FRONTEND_PROTOTYPE_PROMPT.md); design-only scope |
| AdminTerms scaffold usage | [Fixture reference](../tools/scaffold-fixtures/admin-terms/README.md) |

## Agent reading rule

For feature work use the roadmap, package boundaries and its owning guide.
Open architecture/cutover documents for architecture or migration changes.
Reconcile conflicting facts in the owning authority; keep active gates and
ownership only in `pending_log.md`, with concise completed observations in
`PROJECT_LOG.md`.

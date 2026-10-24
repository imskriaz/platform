# Platform documentation index

After the root coordination files, use this index to open only the authority needed for the change. A detailed document owns one subject; this index does not duplicate its rules.

## Authorities

| Need | Authority | Use it for |
| --- | --- | --- |
| Repository workflow and safety | [`AGENTS.md`](../AGENTS.md) | Editing, verification, ownership, and delivery rules |
| Pending tasks and ownership | [`pending_log.md`](../pending_log.md) | First record for every assigned task; unfinished scope, next actions and open gates |
| Completed results and observations | [`PROJECT_LOG.md`](../PROJECT_LOG.md) | Compact verified results and useful observations; no pending-task duplication |
| Detailed engineering rules | [`28-ENGINEERING_RULES.md`](28-ENGINEERING_RULES.md) | Full architecture, data, UI, recovery, and delivery requirements referenced by AGENTS.md |
| Current delivery status | [`09-ROADMAP.md`](09-ROADMAP.md) | Ordered work, acceptance gates, and known gaps |
| Runtime, deployment, recovery | [`10-OPERATIONS.md`](10-OPERATIONS.md) | Node process, resources, migrations, and operations |
| Node/React architecture | [`25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md`](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md) | Stack decision, evidence, and extension constraints |
| Cutover execution | [`26-NODE_REACT_CUTOVER_PLAN.md`](26-NODE_REACT_CUTOVER_PLAN.md) | Migration phases, evidence, and release blockers |
| Core and shared package boundary | [`27-CORE_AND_SHARED_PACKAGES.md`](27-CORE_AND_SHARED_PACKAGES.md) | What belongs in Core, shared packages, Plugins, Themes, and Languages |
| Extension SDK | [`16-EXTENSION_FRAMEWORK.md`](16-EXTENSION_FRAMEWORK.md) | Public lifecycle, hooks, templates, registries, and security |
| Plugin authoring | [`19-PLUGIN_DEVELOPMENT.md`](19-PLUGIN_DEVELOPMENT.md) | Package shape, APIs, storage, hooks, and release checks |
| Theme authoring | [`20-THEME_DEVELOPMENT.md`](20-THEME_DEVELOPMENT.md) | Declarative templates, slots, tokens, and release checks |
| Language authoring | [`21-LANGUAGE_DEVELOPMENT.md`](21-LANGUAGE_DEVELOPMENT.md) | Catalogs, fallback, translation identity, and release checks |
| UI acceptance | [`15-UI_EXPERIENCE_RULESET.md`](15-UI_EXPERIENCE_RULESET.md) | Shared primitives, responsive behavior, accessibility, and visual rules |
| Admin UI acceptance | [`31-ADMIN_UI_ACCEPTANCE.md`](31-ADMIN_UI_ACCEPTANCE.md) | Site addresses, responsive admin audit scope, recovery and verification evidence |
| Form builder | [`29-FORM_BUILDER_PLAN.md`](29-FORM_BUILDER_PLAN.md#forms-and-core-completion-sequence) | Forms/Core completion batches, source baseline, shared consumers, capability gaps, recovery matrix and acceptance gates; also owns builder/product requirements |
| Tenancy, performance, and bugs | [`30-TENANCY_PERFORMANCE_BUG_AUDIT_PLAN.md`](30-TENANCY_PERFORMANCE_BUG_AUDIT_PLAN.md) | Source findings, tenant/API/hook design, query hotspots, implementation order, and acceptance matrix |
| Full code audit and standards adoption | [`32-FULL_CODE_AUDIT_AND_REMEDIATION_PLAN.md`](32-FULL_CODE_AUDIT_AND_REMEDIATION_PLAN.md) | Repository-wide inventory, evidence-linked defects, selective AdonisJS convention adoption, exclusions, owners, dependencies, and acceptance gates |
| AdonisJS developer experience execution | [`33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md`](33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md) | Generators, contract-derived validation, context/errors, lifecycle/fixtures, standalone-code evaluation, and measured developer-speed gates under the audit decision |
| Block/editor contract | [`17-BLOCK_EDITOR_PROJECT.md`](17-BLOCK_EDITOR_PROJECT.md) | Block tree, editor boundary, and Theme integration |
| Complete builder delivery and library selection | [`34-BUILDER_LIBRARY_EVALUATION_PLAN.md`](34-BUILDER_LIBRARY_EVALUATION_PLAN.md) | Consolidated seven-phase Page/Form/Theme goal, library decisions, recovery and final acceptance gates |
| Extension audit evidence | [`22-EXTENSION_COMPLIANCE_AUDIT.md`](22-EXTENSION_COMPLIANCE_AUDIT.md) | Current compliance findings and remediation |
| Community ownership | [`23-COMMUNITY_PLATFORM.md`](23-COMMUNITY_PLATFORM.md) | Plugin ownership boundaries for community features |
| Core, Forms and community parity delivery | [`35-COMMUNITY_PARITY_DELIVERY_PLAN.md`](35-COMMUNITY_PARITY_DELIVERY_PLAN.md) | BuddyBoss feature coverage, baseline, phased owners/dependencies and acceptance; Forums excluded for this delivery |

The remaining numbered documents are focused audits or client plans. They may link back here, but must not introduce a second authority for a contract owned above. When two documents disagree, update the owning authority and record the reconciliation in `PROJECT_LOG.md`.

## Agent reading rule

Start with `AGENTS.md`, `pending_log.md`, compact `PROJECT_LOG.md`, and this index. Record the assigned task in pending before starting; reuse its entry across sessions/chats. For a normal feature, read `09-ROADMAP.md`, `27-CORE_AND_SHARED_PACKAGES.md`, and the one feature authority. Read `25` and `26` only for architecture or migration work. Do not load every document by default.

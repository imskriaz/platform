# Core, Forms and community delivery

Baseline researched 2026-10-23. Plan only, not implementation acceptance.
Scope: Core, Forms, Profiles, Groups, Social Activity and the services needed for
complete community web journeys. **Forums are excluded by user direction**,
including forum records/screens/subscriptions/activity sources.

## Outcome and authorities

Administrators configure a community; members join, manage profiles/privacy,
connect/follow, use groups/activity/messages, control notifications and report
abuse. Advertised settings persist and affect the real journey. Functional
coverage uses this platform's architecture and design, without WordPress runtime
compatibility or copied branding/visuals.

[Community](23-COMMUNITY_PLATFORM.md) owns product boundaries;
[Core](27-CORE_AND_SHARED_PACKAGES.md) owns primitives;
[Forms](29-FORM_BUILDER_PLAN.md) owns its requirements;
[roadmap acceptance](09-ROADMAP.md#complete-feature-acceptance-workflow) owns
completion. This document owns comparative coverage/dependency order. Current
assignments/files/gates belong only in [pending](../pending_log.md).
Existing builder/cutover/audit/release gates remain independent.

LMS/courses, paid commerce, events/video meetings, gamification and native mobile
are separate programs. Their absence precludes whole-BuddyBoss-suite parity.
BuddyBoss treats Forms as integrations; our builder scope remains doc29-owned.

## Source-backed feature coverage

Official sources checked on the baseline date. Phase 0 freezes concrete settings;
use the community feature union rather than vendor pricing-tier names/free claims.

| Reference | Required coverage | Phase |
| --- | --- | --- |
| [Profiles](https://buddyboss.com/features/member-profiles/) / [configuration](https://buddyboss.com/docs/configure-platform-settings-readylaunch/) | Fields/sets/types/repeats/social links/audiences; names/URLs/avatar/cover/defaults, directory grid/list/advanced search, header/navigation/action order, connection/follow/invite rules, export/closure | 3, 5, 10 |
| [Groups](https://buddyboss.com/features/social-groups/) / [controls](https://buddyboss.com/docs/configure-group-settings-in-buddyboss/) / [hierarchy](https://www.buddyboss.com/doc-categories/social-groups/) | Public/private/hidden, creation/join rules, roles/types, directories/headers/navigation/images, parent/subgroups, subscriptions, whole-group communication | 6, 9, 10 |
| [Activity](https://buddyboss.com/features/activity-feed/) / [settings](https://buddyboss.com/docs/configure-activity-settings-in-buddyboss/) / [topics](https://buddyboss.com/docs/how-to-enable-and-manage-buddyboss-activity-topics/) | Relevant/personal/group feeds, posting/comments/source permissions, filters/search/refresh, edit windows, titles/featured images, pins/schedules/polls/sharing/threaded comments, global/group topics; exclude forum sources | 7, 8 |
| [Reactions](https://buddyboss.com/features/like-reactions/) | Like/emotion/custom labelled icons, post/comment reactions and count-preserving management | 8, 9 |
| [Media](https://buddyboss.com/features/media-uploading/) | Photos/albums, audio/video, documents/folders/previews, emoji/GIF, batch/type/access/upload bounds | 1, 3, 6, 8, 9 |
| [Moderation](https://buddyboss.com/features/moderations/) | Reports/blocks/reasons/review, thresholds for hide/suspend, reversal/operator alerts | 4 + content adapters |
| [Messaging](https://buddyboss.com/features/messaging/) | Private/group threads, contact/participant rules, inbox/unread/archive/search, files, recent popup and participant/media panels | 9 |
| [Notifications](https://buddyboss.com/features/notifications/) / [message email](https://buddyboss.com/docs/how-to-configure-messaging-emails-in-buddyboss/) | Bell/history/toasts/read state, event/channel preferences/retention/push, active-user suppression and delayed/coalesced unread email | 1, owner events, 10 |
| [Comparison](https://buddyboss.com/pricing/) | Social login/invites, global search/digests, bookmarks/subscriptions, language/domain restrictions/SEO | 1, 5, 8, 10, 11 |
| [Member blogging](https://buddyboss.com/features/member-blog/) | Editor/drafts/review/scheduling, own-post/profile tab, directory/categories/tags/bio, bookmarks/sharing and activity publication | 11 |
| [Offload](https://buddyboss.com/features/offload-media/) | Equivalent bounded storage/CDN adapters, migration/optimization/usage and private access; retain local operation | 1, 10 |
| [Forms](29-FORM_BUILDER_PLAN.md) | Authoring/runtime/progress/Entries/files/confirmation/delivery/privacy/providers | 2, 10 |

## Starting position and ownership

| Owner | Baseline and reconciliation |
| --- | --- |
| Core | Existing `api/src/core/`, `core/`, migrations/OpenAPI own identity/RLS, tasks/outbox, uploads/hooks/client/UI. Reuse them; existing release gates remain. |
| Forms | Substantial API/Web and migration00084–00100 foundations. Follow doc29 completion batches, including current field-host and delivery gaps; do not rebuild or infer final acceptance. |
| Profile | Directory/typed values/privacy/relationship sources and operations exist. Match self-edit/export/erasure/graph evidence to current revision before acceptance; guide status differs from broader browser readiness. |
| Community/Moderation/Messaging | Not in baseline `builtInPluginRegistrations` or inspected first-party roots; planned modules. Generic comments/notifications do not establish them. |
| Providers/presentation | Existing Notifications Plugin, Themes/Languages and registries remain separate lifecycles. |

Core owns product-neutral primitives; Forms owns definitions/responses; Profile
owns member facts/relationships; Community groups/activity; Moderation cases/
enforcement; Messaging conversations; existing content/editor owns blog posts.
Profile's relationship/block record ownership must be reconciled with Moderation's
shared-block wording before implementation: one authority/public contract, no
duplicate block storage. Treat this as a Phase 0 gate, not authorization for a
second record system.

Claim exact API module/package/manifest, Web, migrations, OpenAPI/client,
catalogs/tests/fixtures and guide files before each phase. Enumerate all affected
consumers before shared changes, especially Forms/Profile/Post Fields. No private
cross-Plugin table reads or duplicate queue/auth/runtime authorities.

## Phase-by-phase delivery

Every phase includes complete UI, persistence, translations, lifecycle, security
and recovery with the common gates below. Dependency changes are explicit slices;
accept one owning journey before the next. Estimate after Phase 0 measures gaps
and Codex waits, disclosing reused caches. No protected-data reset is authorized.

| Phase | Owner; dependencies | Work and observable exit |
| --- | --- | --- |
| **0. Baseline/acceptance** | Root; current sources/evidence | One row per feature/setting with source/version, owner/API/route/roles/scope, implemented/verified/missing/blocked, evidence and phase. Resolve status/block ownership, privacy defaults and guest visibility; inventory consumers/protected data/release dependencies. **Exit:** one owner and measurable journey for every required feature. |
| **1. Core foundations** | Core; 0 | Required install/upgrade/restore, auth/account/social-login adapter binding, tenancy/capabilities and extension fail-closed activation. Finish required typed-field/private-media/storage/HTTP/task/outbox/search/realtime quotas/replay/revocation/restart/diagnostics. Keep social policy Plugin-owned. **Exit:** fresh and populated install/restart/restore, revoked HTTP/socket/media access and bounded outage/capacity recovery; dependent consumers pass. |
| **2. Forms** | Forms; 1 | Execute [doc29](29-FORM_BUILDER_PLAN.md#forms-and-core-completion-sequence): truthful field hosts, Populate/Suggestions/adapters, authoring/templates/import/export/preview/embed/publish, progress/limits/schedules/files, confirmations/delivery attachments, partial-entry consent, Entries/CSV/privacy/audit/integrations. Don't Save/moderation/sensitive settings need owners; no password answers. **Exit:** create → publish/embed → submit/resume → recover → Entries/cleanup after reload, without duplicate response/delivery; shared hosts and applicable builder gates pass. |
| **3. Profile/identity/privacy** | Profile; 1 + shared fields from 2 | Self/admin edits, member-type fields/defaults/audiences/registration contributions/social links, avatar/cover cropping/defaults, names/stable URLs/header/nav, grid/list/filter/search and contributed future tabs. Own export/erasure UI does not imply other owners' deletion. **Exit:** persisted edits change profiles/directories; guest/member/connection/self projections obey privacy. Explicit type/deleted-field policy; connection-only fields closed until 5. |
| **4. Safety/moderation** | Moderation; 1, 3, single Profile block contract | Reasons/reports/blocks/cases/history, hide/restore/suspend/reinstate, thresholds/alerts and content-owner enforcement adapters. Protect reporter identity, safe audit, reversal and duplicate-resistant thresholds. **Exit:** report/block → enforce → reverse survives concurrency; direct URL/search/media/delivery cannot bypass safety. Later feeds/chat require adapters. |
| **5. Relationships/onboarding** | Profile; 3–4 | Accept request/accept/decline/remove, cancellation/follows/lists/counts/auto-follow/type contact rules, invite expiry/revoke/resend and Core-backed onboarding defaults. Invites cannot grant privilege; directory/profile actions emit durable notifications. Message actions await 9. **Exit:** two-member graph/invite journeys across reload/tabs, races/blocks/expiry with correct counts/audiences/delivery. |
| **6. Groups** | Community; 4–5 | CRUD/archive, privacy/types/bounded acyclic hierarchy, images/directory/header/nav, roles/member lists and join/request/review/leave/remove/ban/invite/subscription. Consume public Profile/capability/entitlement rules; explicit last-owner handover/child privacy, no implicit child access. Feed/message tabs await 7/9. **Exit:** membership/admin survives races/reload without hidden-name/count/member/content leaks. |
| **7. Social Activity** | Community; 6 + safety/Profile | Global/member/group/relevant feeds, audiences/composer/edit/delete windows/titles/comments/threading, cursors/permalinks/reconnect. Own/following/connections/groups/mentions/reacted filters/search; authorized post/member/group event sources after commit, no forum sources. **Exit:** post/discover/reply/edit/delete/reload per audience, catch-up without duplicates/loss; privacy/deletion invalidates stale access/counts/mentions. |
| **8. Engagement/media** | Community; 7 + Core media/tasks | Reactions/custom emoji/count preservation, bookmarks/subscriptions/pins/topics/permissions/polls, scheduling/edit/cancel/publish/comment closure, featured images/sharing. Albums/audio/video/documents/folders/previews/emoji/GIF/link previews reused in group/member tabs. No private-source widening or private-network fetch. **Exit:** durable effects, concurrent vote policy, reboot-safe once-only scheduled publication with permission recheck, cancellation, quota cleanup and current visibility checks. |
| **9. Messaging** | Messaging; 4–6 + media from 8 | Private/group threads/participants, rich messages/files/reactions/receipts, unread/archive/search, panels/recent popup and profile/directory/group entry. Type/connection/block/contact and leave/remove/history rules; bounded whole-group fan-out/snapshots. Realtime catch-up plus delayed/coalesced unread email through Core. **Exit:** durable sends/files/read state, no duplicate/unread drift; revoked/blocked/removed users lose socket/download access. |
| **10. Discovery/delivery/accounts** | Core + serialized owner slices; 2–9 | Authorized global member/group/activity/comment/media/post search plus private message search. Preferences/bell/history/toasts/read/subscription/digest/retention/push opt-in/revoke/suppression, rechecking eligibility at dispatch. Cross-owner export/closure/handover/erasure, domain restrictions, usage/quotas and local/offload/CDN migration/optimization. **Exit:** no private search/count leaks; real selected email/push delivery/failure/retry; all-owner closure preserves legal audit; storage cutover/rollback/outages safe. Missing provider credentials keep that gate open. |
| **11. Publishing/presentation** | Existing content/editor + community; 8–10 | Member editor/autosave/drafts/review/schedule, own-post/profile tab, directory/taxonomies/bio/bookmark/subscription/sharing and activity projections. One content/comment authority, capabilities/types/moderation. Theme/Site navigation/layout/locale/accessibility/SEO/Open Graph/private indexing. **Exit:** draft/review/publish/schedule reaches feed/search/profile; edit/delete/privacy reconcile projections; settings/tabs/dialogs render in configured Themes/locales. |
| **12. Combined release** | Root; 0–11 + applicable release gates | Freeze final source, full feature/role/state ledger, clean install/populated upgrade/backup/restore/reboot/outage/cleanup, plans/load/resources. Reconcile revision evidence, safely remove owned fixtures/auth and publish verified coherent milestone. **Exit:** no required gap/skip; claim parity only for declared community web set, Forums excluded. |

## State and recovery acceptance matrix

Apply the complete [roadmap state matrix](09-ROADMAP.md#complete-feature-acceptance-workflow)
before implementation, with explicit inapplicability reasons. Unique community
invariants: graph/votes/events/delivery cannot duplicate or bypass quotas; revoked,
blocked or suspended access ends across HTTP/sockets/media/search/counts; hidden
group/relationship facts never leak; schedules/outbox survive lease/reboot while
rechecking eligibility; cross-owner erasure preserves required legal audit.
Bound content/URL/file/provider input and diagnostics. Measure normal/degraded
workloads without loosening budgets or claiming unmeasured scale/vendor speed.

## Verification and progression

Finish each complete phase and applicable recovery before focused checks, then
root `pnpm test`, serialized `pnpm test:all`, types/lint/build and applicable
OpenAPI/client/catalog/manifest, migration/RLS/query-plan, security/resource/fault
gates. Follow [engineering rules](28-ENGINEERING_RULES.md).

Render through single `node tools/platform.mjs dev`, committed Playwright config,
frozen relevant source, reused authenticated context and before/after snapshots
at 390×844, 1024×768, 1440×900 and 1920×1080. Inspect all roles/states/tabs/dialogs,
keyboard/focus/44px targets, compact layout/overflow, requests/console and durable
effects. Keep evidence/auth under ignored `output/playwright/`, remove auth and
owned fixtures, restore ready/info/login probes. No parallel production bundle.

Record revision, command waits/cache reuse and passed/failed/skipped/not-run.
Required unavailable gates stay open in pending; compact completed results go in
PROJECT_LOG. Smaller accepted milestones never close this complete outcome.

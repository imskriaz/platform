# Core, Forms and BuddyBoss community delivery plan

Baseline researched: 2026-10-23. This is a plan, not implementation acceptance.
Scope: Core, Forms, Profiles, Groups, Social Activity and the community services
needed to complete their journeys. **Forums are excluded by user direction**;
forum screens, records, subscriptions and forum-only activity sources are not gates.

## Outcome and authorities

An administrator configures a community; a member joins, completes a profile,
connects/follows, joins groups, publishes/discovers activity, exchanges messages,
controls notifications/privacy and reports abuse. Every advertised setting saves,
survives reload and changes the real journey. Target functional parity for the
declared community web features, using this platform's design and architecture.

This document owns delivery sequence and comparative coverage. Product boundaries
stay in [Community](23-COMMUNITY_PLATFORM.md), reusable contracts in
[Core/shared packages](27-CORE_AND_SHARED_PACKAGES.md), Forms requirements in
[Forms](29-FORM_BUILDER_PLAN.md), and completion gates in
[the roadmap](09-ROADMAP.md#complete-feature-acceptance-workflow). Existing builder,
cutover and audit gates remain independent. Active assignments, file claims and
unfinished acceptance belong only in [pending](../pending_log.md).

Courses/LMS, paid commerce, events/video meetings, gamification and native mobile
remain separate extension/client programs under the Community authority. These
are outside the named modules; their absence prevents entire-BuddyBoss-suite
parity claims. No PHP/WordPress runtime compatibility, vendor branding or copied
visual design is required. Forms follows its existing product contract: BuddyBoss
lists form products as integrations, rather than defining our builder scope.

## Source-backed feature coverage

Official sources checked on the baseline date. Freeze concrete settings and
behaviors in Phase 0. Pricing and older plan-comparison documentation differ on
tier placement; use the community feature union without importing tier names or
claiming every feature is free.

| Reference | Required coverage | Phase |
| --- | --- | --- |
| [Profiles](https://buddyboss.com/features/member-profiles/) | Field sets/types, repeaters/social links, field audiences, connections/follows, invitation rules, profile navigation, export/account closure | 3, 5, 10 |
| [Profile configuration](https://buddyboss.com/docs/configure-platform-settings-readylaunch/) | Names/safe stable URLs, avatars/covers/defaults, header/card elements, grid/list directory, advanced search, action ordering, default types | 3, 5 |
| [Social groups](https://buddyboss.com/features/social-groups/) | Public/private/hidden groups, creation/join rules, roles/types, directory/header/navigation settings, images and whole-group messages | 6, 9 |
| [Group controls](https://buddyboss.com/docs/configure-group-settings-in-buddyboss/) and [hierarchies](https://www.buddyboss.com/doc-categories/social-groups/) | Parent/subgroups, subscriptions, creation restrictions and group communication | 6, 9, 10 |
| [Activity feed](https://buddyboss.com/features/activity-feed/) | Relevant/personal/group feeds, filters/search, refresh, titles/featured images, edit windows, pins, scheduling, polls, sharing and threaded comments | 7, 8 |
| [Activity settings](https://buddyboss.com/docs/configure-activity-settings-in-buddyboss/) and [topics](https://buddyboss.com/docs/how-to-enable-and-manage-buddyboss-activity-topics/) | Posting permissions, comment controls, source-event switches, global/group topics and permissions; exclude forum sources | 7, 8 |
| [Reactions](https://buddyboss.com/features/like-reactions/) | Like/emotion modes, post/comment reactions, custom labelled icons, management and count-preserving changes | 8, 9 |
| [Media](https://buddyboss.com/features/media-uploading/) | Photos/albums, video/audio playback, documents/folders/previews, emoji/GIF picker, upload/batch/type/access limits | 1, 3, 6, 8, 9 |
| [Moderation](https://buddyboss.com/features/moderations/) | Reports, personal blocks, reasons, review history, hiding/suspension thresholds, reversal and operator alerts | 4; later content adapters |
| [Messaging](https://buddyboss.com/features/messaging/) | Private/group threads, inbox/unread/archive/search, attachments, recent-thread popup, participant/media panels and contact rules | 9 |
| [Notifications](https://buddyboss.com/features/notifications/) and [message email behavior](https://buddyboss.com/docs/how-to-configure-messaging-emails-in-buddyboss/) | Bell/history/toasts/read state, event/channel preferences, retention, web push, active-user suppression, delayed/coalesced unread-message email | 1 primitives; owner events; 10 |
| [Feature comparison](https://buddyboss.com/pricing/) | Social login/member invitations, global search, digests, post bookmarks/subscriptions, language, domain restrictions and SEO surfaces | 1, 5, 8, 10, 11 |
| [Member blogging](https://buddyboss.com/features/member-blog/) | Member editor/drafts, review/scheduling, own-post/profile tab, directory/categories/tags, author bio, sharing/bookmarks and activity publication | 11 |
| [Media offload](https://buddyboss.com/features/offload-media/) | Equivalent storage/CDN adapter, access safety, bounded migration/optimization and usage reporting; retain local operation | 1 boundary; 10 |
| [Existing Forms contract](29-FORM_BUILDER_PLAN.md) | Authoring/runtime, progress/responses, attachments, confirmations/delivery, privacy and supported providers | 2; integration in 10 |

## Starting position and ownership

Presence in source is not a current acceptance pass.

| Owner | Inspected evidence | Implication |
| --- | --- | --- |
| Core | `api/src/core/`, migrations, `api/openapi/openapi.yaml`, `core/` | Reuse identity/RLS, tasks/outbox, uploads, hooks, client and UI; reconcile existing release gates. |
| Forms | `api/src/plugins/forms/`, `web/src/features/forms/`, migrations 00084–00100 and Forms guide | Substantial implementation; finish remaining capabilities and combined builder gates instead of rebuilding. |
| Profile | `api/src/plugins/profile/`, `web/src/features/profile/`, migrations 00057/00058 and member/connection OpenAPI operations | Directory, values, privacy and relationship code exist; complete member/graph journeys require evidence. |
| Community/Moderation/Messaging | Absent from `builtInPluginRegistrations` in `api/src/core/plugins/registry.ts`; inspected first-party roots contain Forms/Profile/Memberships | Treat as planned, not installed/accepted. Generic comments/notifications do not establish these modules. |
| Providers/presentation | `plugins/notifications/`, notification UI and existing Themes/Languages | Extend public registries; preserve separate lifecycles. |

Status reconciliation: Community labels Profile self-values complete while the
roadmap leaves rendered self-edit/privacy journeys open; source contains self-edit
UI. Forms retains older open delivery notes beside newer acceptance. Phase 0
must match evidence to revision/journey and correct owning notes before assigning
accepted status. Do not infer either missing code or current acceptance from prose.

Core owns reusable primitives; Forms owns definitions/responses; Profile owns
member facts/graph; Community owns groups/activity; Moderation owns cases and
enforcement; Messaging owns conversations. Existing post/editor contracts own
blog content. Themes own presentation and Languages own catalogs.

Community's ownership table mentions blocks under both Profile and Moderation.
Phase 0 must clarify the single-record authority before implementation: retain
Profile's declared relationship ownership; Moderation consumes its public block
contract for cases/automation. Do not create duplicate block storage.

Before each implementation phase claim exact files/hunks in pending. Expected
families: owning API Core/Plugin module and package/manifest, Web feature,
migrations, OpenAPI/generated client, translations, fixtures/tests and guide.
New Plugins follow the extension packaging authority, not hardwired Core domains.
Before shared-field changes enumerate Forms, Profile and Post Fields; before
identity/media/delivery/search changes enumerate all affected consumers. Update
producers/consumers together. No private-table cross-Plugin reads, duplicate
queue/outbox, new framework or parallel authentication authority.

## Phase-by-phase delivery

Each phase delivers UI, persistence, security, recovery, translations, lifecycle
and verification together. Each exit includes the common gates below. Accept one
owning journey before the next; isolate shared dependency changes explicitly.
No calendar estimate until Phase 0 measures actual gaps and Codex command waits.

### Phase 0 — Freeze the baseline and acceptance ledger

Owner: root; dependencies: existing sources/evidence. Expand the coverage table
to one row per feature/setting: owner, source/version, route/API, roles,
implemented/verified/missing/blocked state, evidence and phase. Resolve status and
block-authority ambiguities in owning guides. Fix Network/Site scope, guest
visibility and privacy defaults before schema design. Inventory shared consumers,
protected data and existing builder/cutover/release dependencies.

Exit: every required feature has one owner and observable journey/exit check;
estimates use remaining work and measured Codex runs with cache reuse disclosed.
Planning does not authorize database reset or migration of protected data.

### Phase 1 — Complete required Core foundations

Owner: Core; dependency: 0. Finish necessary install/upgrade/restore, auth/session
and account lifecycle, social-login adapter binding, tenancy/capabilities,
extension contracts and fail-closed activation. Complete required shared gaps in
typed fields, private media/storage, bounded HTTP, tasks/outbox, search and
realtime: quotas, replay, revocation, worker restart and diagnostics. Keep social
policy in Plugins and retain the single Node listener/public APIs.

Exit: fresh install and populated upgrade/restart/restore work; revocation stops
HTTP/socket/media access; outages/full capacity stay bounded; existing consumers
pass together. Unmet existing architecture/release gates remain open.

### Phase 2 — Complete Forms operation end to end

Owner: Forms; dependency: 1. Reconcile Forms/builder evidence and finish supported
schema/capability validation, pages/conditions/repeaters, templates/import/export,
revision recovery, preview/embed/publish, progress/drafts, limits/schedules,
private attachments, confirmations/delivery, Entries/search/CSV and retention/
redaction/audit. Close partial-entry/delivery-attachment gaps. Implement configured
Populate/Suggestions/providers through registered bounded adapters. Unsupported
capabilities stay unavailable and cannot publish. Define Don't Save, moderation
and sensitive-input policy through their owners before enabling those controls;
never store raw passwords as answers. Optional Forms add-ons retain doc29 scope.

Exit: create → publish/embed → submit/resume → recover receipt → operate Entries
and cleanup survives reload. Retry creates no duplicate response/delivery. Shared
Profile/Post consumers and applicable combined builder gates pass; this does not
close independent Page/Theme work.

### Phase 3 — Complete Profile identity, fields and privacy

Owner: Profile; dependencies: 1 and accepted shared-field contract from 2.
Finish self/admin edits, type-specific fields/defaults, audiences, registration
field contribution, social links, avatar/cover cropping/defaults, display names,
safe stable URLs, headers/navigation and directory grid/list/search/filtering.
Compose future tabs through registered contributions. Finish Profile export/
erasure UI without implying deletion of other owners' records.

Exit: edits/settings survive reload and change real profiles/directories;
guest/member/connection/self projections return only allowed facts/media. Type
changes/deleted fields follow explicit data policy. Connection-only audiences
remain closed until Phase 5 supplies an authorized relationship.

### Phase 4 — Deliver Moderation and safety contracts

Owner: Moderation; dependencies: 1, 3 and Profile's single block authority.
Deliver reasons, member/content reports, block management, review/history,
hide/restore, suspend/reinstate, configured thresholds and alerts. Publish
content-owner enforcement contracts; later owners add their adapters. Restrict
reporter identity, retain safe audit decisions, prevent duplicate threshold
inflation and provide authorized reversal.

Exit: report/block → review/enforce → reverse works under concurrency/retry.
Direct URLs, search, media and notifications cannot bypass safety. Later feeds
and chat cannot ship without their enforcement adapters.

### Phase 5 — Complete Profile relationships and onboarding

Owner: Profile; dependencies: 3–4. Accept existing request/accept/decline/remove
code end to end; finish cancellation, follows/lists/counts, optional auto-follow
and type-based contact rules. Add invitation expiry/revoke/resend and onboarding
defaults through Core identity; untrusted invites cannot grant privilege. Add
real directory/profile actions and durable notification events. Message actions
activate with Phase 9.

Exit: two members complete graph/invite journeys across reload/tabs, including
simultaneous requests, stale revisions, blocked accounts and expired invites;
counts, audiences and delivery match committed facts.

### Phase 6 — Deliver Groups

Owner: Community; dependencies: 4–5. Deliver create/edit/archive/delete,
public/private/hidden privacy, types, parent/subgroups with cycle/depth bounds,
images, directory/sorting, headers/navigation, roles/member lists and
join/request/approve/reject/leave/remove/ban/invite/subscription flows. Access
rules consume public Profile/capability/entitlement contracts. Define last-owner
handover and independent child privacy; parent membership grants no implicit
child access. Feed/message tabs activate with 7/9.

Exit: group administration/membership survives reload and races; hidden names/
counts and private content/member lists never leak to unauthorized users.

### Phase 7 — Deliver Social Activity

Owner: Community; dependency: 6 and Profile/Moderation contracts. Deliver global,
member/group/relevant timelines, audiences, composer, edit/delete windows,
titles, comments/replies/threading, bounded paging, permalinks and refresh/
reconnect. Add own/following/connections/groups/mentions/reacted-to filters and
search. Register permitted member/group/post event sources after commit;
exclude forum events. Apply authorization to items, counts and mentions.

Exit: post → discover → reply → edit/delete → reload works for each audience;
cursor catch-up neither loses nor duplicates items; privacy/deletion invalidates
stale representations and access.

### Phase 8 — Complete engagement and community media

Owner: Community; dependency: 7 plus Core media/tasks. Deliver reactions/custom
emoji/count-preserving changes, bookmarks/post subscriptions, pins, topics and
permissions, polls/voting/closing, schedule/edit/cancel/publish, comment closure,
featured images and sharing. Complete media albums, video/audio, documents/
folders/previews, emoji/GIF providers and safe bounded link previews; reuse in
member/group tabs. Private-source shares must not widen access. Protect outbound
preview fetches from private-network access.

Exit: features persist and produce their public effects; concurrent votes obey
policy; schedules publish once after reboot and recheck permission; cancellation
prevents publication; quota failures clean temporary objects; shared links
recheck current source visibility.

### Phase 9 — Deliver Messaging

Owner: Messaging; dependencies: 4–6 and 8's media contract. Deliver private/group
conversations, participant lifecycle, rich messages/attachments/reactions,
read receipts, unread/archive/search, participant/media panels and recent-thread
popup. Add profile/directory/group entry points, connection/type contact rules,
leave/remove/history policy and bounded whole-group messages. Use Core realtime
with durable catch-up and delayed/coalesced unread email through the outbox.

Exit: sends/files/read state survive reload/reconnect without duplicates or
unread drift. Block/removal/revocation stops existing socket/download access;
whole-group sends use defined membership snapshots and bounded fan-out.

### Phase 10 — Complete shared discovery, delivery and account operations

Owner: Core contracts and serialized consumer slices; dependencies: 2–9.
Finish authorized global member/group/activity/comment/media search and private
message search; existing post owner registers its results. Deliver event/channel
preferences, bell/history/toasts/read state, subscriptions/digests, retention,
push opt-in/revoke and active-user suppression; recheck eligibility at dispatch.
Complete cross-owner export/account closure, retention/erasure, organizer
handover, domain restrictions, storage usage/quotas and adapter-based offload/
CDN/migration/optimization. Keep local installation and required tooling free
and reproducible; no mandatory paid provider.

Exit: search/previews/counts disclose no private data; selected email/push
adapters have delivery/failure/retry evidence; closure covers every owner while
preserving required audit/legal retention. Storage cutover/rollback and provider
outages preserve data. Missing external credentials leave that delivery gate open.

### Phase 11 — Complete member publishing and presentation

Owner: existing post/editor authority plus community contributions;
dependencies: 8–10. Deliver member editor/autosaved drafts, review/scheduling,
own-post/profile tab, public directory/categories/tags, bio, bookmarks,
subscriptions/sharing and activity projections through existing contracts.
Keep content/comments singular; apply capabilities/types/moderation. Finish
navigation/layout settings, locale catalogs, accessible responsive states and
SEO/Open Graph/private indexing through Themes/Languages and Site settings.

Exit: draft → review → publish/schedule → feed/search/profile works; edit/delete/
privacy updates reconcile projections. Settings, dialogs/tabs and configured
Themes/languages have rendered acceptance.

### Phase 12 — Combined acceptance and release

Owner: root; dependencies: 0–11 and applicable existing release gates. Freeze
source; run the full feature/role/state ledger, clean install, populated upgrade,
backup/restore, reboot, outages, cleanup, measured query plans/load and resource
gates. Reconcile evidence by revision; remove test auth/fixtures safely; update
owning guides/logs and commit/push only the verified coherent milestone.

Exit: every required ledger row passes with no known in-scope gap or required
skip. Claim community web parity for this declared set, Forums excluded; do not
claim whole-suite/mobile/commercial-extension parity.

## State and recovery acceptance matrix

Audit every phase before implementation; explain genuinely inapplicable cases.

| State | Required result/recovery |
| --- | --- |
| Normal/loading/empty | Complete journey, bounded reads, stable navigation and accessible empty/success states; reload persistence. |
| Offline/reconnect | Preserve safe edits where supported; distinguish unsent/uncertain/accepted; recover authoritative state without silently replaying uncertain writes. |
| Stale/concurrent/duplicate | Recoverable revision conflicts, transactional uniqueness/idempotency; no lost updates, duplicate relationships/votes/events/delivery or quota bypass. |
| Missing/partial/malformed | Deleted member/group/field/file and partial replies fail safely; boundary validation, recoverable input and no invented success. |
| Queue/storage full | Bounded admission/actionable state; required side-effect reservation rolls back its transaction; clean unclaimed uploads; never promise unreserved delivery. |
| Reboot/lease expiry | Durable tasks/outbox/uploads/schedules recover; expired leases retry; committed facts remain discoverable without duplicate effects/leaks. |
| Timeout/cancel/retry | Bounded work; distinguish canceled-before-commit from uncertain outcome; read recovery or identical idempotent retry follows owning contract. |
| Dependency failure | Missing/disabled Plugin, outage, bad credentials or failed storage/search/realtime adapter fails closed with bounded retry and visible recovery. |
| Authorization/tenancy | Guest/self/member/connection/group role/moderator/admin, cross-Site/Network, revoked/blocked/suspended users checked on HTTP, sockets, media, search/counts and delivery. |
| Expiry/privacy/cleanup | Bounded invite/token/schedule/retention lifetimes; invalidate stale access; export/erasure follows each owner and retention policy. |

Content phases also cover sanitization, unsafe URLs/files, rate/admission limits
and redacted audit logs. Measure normal/degraded behavior at unchanged configured
limits; do not invent scale or BuddyBoss performance comparisons.

## Verification and progression

Finish the entire phase and applicable recovery implementation before tests.

1. Focused owner/shared-consumer checks and applicable database integration.
2. Root `pnpm test`, serialized workspace `pnpm test:all`, types/lint/build,
   OpenAPI/client/catalog/manifest drift, migrations/RLS/query plans and applicable
   security/resource/fault gates. Use current repository scripts/build workflow.
3. Rendered acceptance through `node tools/platform.mjs dev`, committed
   `.playwright/cli.config.json`, one reused authenticated context and frozen
   relevant sources. Check 390×844, 1024×768, 1440×900, 1920×1080, all required
   roles/states/dialogs/tabs, keyboard/focus, 44px targets, compact alignment,
   overflow, console/requests and save/reload. Keep evidence/auth under ignored
   `output/playwright/` and remove auth afterward; no parallel production bundle.
4. Probe `/ready`, `/api/v1/info`, `/login`; record exact revision, commands/waits,
   cache reuse and passed/failed/skipped/not-run results. A required unavailable
   environment/provider gate leaves that feature open.

Each implementation assignment keeps its next dependency/open gates in pending.
Completion removes only that assignment and records a compact PROJECT_LOG result.
The plan defines future scope, not a duplicate pending-task ledger. Smaller
milestones can be accepted by name but cannot close this complete outcome.

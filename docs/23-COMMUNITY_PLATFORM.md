# Community ownership

This is the product/ownership authority. The
[scoped delivery plan](35-COMMUNITY_PARITY_DELIVERY_PLAN.md) owns feature coverage
and phase exits; **Forums are excluded from that delivery**, retained here only
as broader independent product inventory. No WordPress/PHP compatibility, old
route aliases, dual contracts or mobile-only API.

## Ownership

| Authority | Owns |
| --- | --- |
| Core | Identity/session, Network/Site/RLS, capabilities, typed fields, tasks/outbox, media/search/events/realtime/HTTP/OpenAPI primitives. No community business records/policy. |
| Profile Plugin | Profile fields/values/audiences, member types, directory/detail and relationship/connection records. |
| Moderation Plugin | Reports/cases/actions, safe reasons/history, suspension/enforcement contracts; consumes content/identity owners. Reconcile shared block storage with Profile before implementation; one record authority. |
| Community Plugin | Groups/membership/invites and activity/comments/reactions over its records. |
| Forums Plugin | Forums/topics/replies/subscriptions/moderation state; outside current scoped delivery. |
| Messaging Plugin | Conversations/participants/messages/receipts/attachments/inbox; consumes relationship/block contracts. |
| Memberships Plugin | Plans/subscriptions/eligibility/entitlements; independent of social/group membership and Profile visibility. |
| Mobile | Later shared-contract client, no backend/storage/authorization authority. |

Each Plugin owns its migrations/repository/validation/service, capabilities/hooks,
HTTP/generated types, UI/tests/catalogs and lifecycle. Cross-owner reads use
versioned public contracts or shared Core primitives, never private tables.

## Delivery order

1. Profile foundation: Plugin-owned authenticated `/members`, active/capability
   enforcement, bounded search/paging, member detail and typed audiences.
2. Moderation safety: reports/block contract, suspension, retention/privacy and
   review. Resolve block authority before adding storage.
3. Profile graph: request/accept/decline/remove, privacy-aware counts, notifications,
   replay and block interaction.
4. Community groups/membership/invites, activity/comments/reactions/private media.
5. Messaging with blocks, bounded inbox, attachments and durable realtime/delivery.
6. Shared search/preferences/push/privacy/health/backup/load/accessibility finish.
7. Mobile after browser/API acceptance; generated client/auth/replay/paging/errors.

Forums remain independently sequenced after Community and before any
Forum-dependent integration; they do not block the current Forums-excluded plan.

## Foundations and revalidation

Profile source owns `/members` directory/member detail, audience-safe projections,
self-value editing and capability-gated export/revision-bound erasure. These use
Core fields and forced RLS; updates address only owned field identities, omit
hidden/password values and never implicitly erase Core/legal/audit records.
Seeded Networks activate Profile through real lifecycle hierarchy.

Match self-edit/privacy/graph browser evidence to current source before marking
journeys accepted. Community/Moderation/Messaging source presence/activation is
independent of generic Core comments/notifications. Current ownership/gaps are
recorded only in [pending](../pending_log.md).

## Reuse and bounds

Keep existing typed Node/PostgreSQL primitives rather than adopting another
framework's runtime/container/config/queue/storage/auth. Preserve typed
WordPress-style hooks/capabilities/resources/blocks/templates/catalogs. Exclude
arbitrary options/meta stores, PHP/rewrite/XML-RPC/pingbacks/file editors/scripts.
LMS/events/commerce/gamification/video remain optional owning Plugins.

Use cursor paging for growing feeds/messages, bounded offsets for stable small
lists, relational queryable facts and measured indexes. Prefer bounded projections
without N+1/count scans, explicit timeouts and only public/revision-aware caches.
Emit events after commit; durable work uses existing tasks/outbox. Disabled Plugins
expose no partial route/UI/handler behavior. Server projections enforce audiences;
clients never receive hidden values for local filtering.

Every slice follows [roadmap acceptance](09-ROADMAP.md#complete-feature-acceptance-workflow),
including lifecycle, query-plan/RLS, generated contracts/catalogs and rendered
states. Finish the complete implementation/recovery audit before tests.

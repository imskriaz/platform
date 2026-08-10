---
type: Data Model Reference
title: AlumniCommons Data Model
description: Conceptual relational domains, the meta extension model, access levels, indexing strategy, and projections.
resource: ../services/api/db/migrations/
tags: [database, postgresql, migrations, sqlc, rls, schema]
status: active
stale_after: 2026-11-08
---

# Data Model

> The executable migration chain beginning with [`00001_schema.sql`](../services/api/db/migrations/00001_schema.sql) and the generated sqlc contracts are the only schema authority. This document explains concepts without duplicating executable DDL. The current verified runtime shape is **45 application tables, all with row level security enabled and forced**.

## Overview

AlumniCommons uses a **dynamic data model**: features like events, jobs, and courses are configured types, not new tables. The schema is designed for a ten-year horizon under two constraints — performance and reliability — so flexibility lives in exactly one principled extension point instead of scattered one-off tables.

## Mandatory Storage Rules

- Each mutable business fact has one authoritative table and column.
- Denormalized search, analytics, feed, rank, and reporting records are rebuildable projections with a documented source.
- Any value used for filtering, joining, sorting, permissions, uniqueness, aggregation, reporting, retention, or indexing uses a typed column.
- JSONB is limited to opaque whole-payload storage such as a versioned block configuration that is not queried by internal keys.
- Important queries require representative `EXPLAIN (ANALYZE, BUFFERS)` evidence and purpose-built indexes; unused or overlapping indexes are removed.
- Schema changes remove replaced tables, columns, indexes, policies, and triggers after verification. The database does not retain compatibility structures.

## The Meta Model (WordPress approach, performance-engineered)

WordPress-class extensibility comes from four cooperating concepts, with the two classic WordPress performance traps designed out (all-TEXT meta values and unindexed meta lookups):

| Concept | Table(s) | WordPress analog | Performance design |
|---|---|---|---|
| Universal identity | `entity` | `wp_posts` id space | Every addressable object shares one BIGINT id sequence; `kind` discriminates; `(network_id, kind, id)` index |
| Configured types | `type_def` | registered post types | Network-defined kinds (`article`, `event`, `job`, `course`, …) linked to a schema |
| Typed fields | `schema_def`, `field_def`, `profile_section_def` | field registry | Versioned schemas; fields carry type, validation, and presentation metadata |
| Typed values | `entity_field_value` | `wp_postmeta` | **Typed columns** (`value_string/number/boolean/timestamp/opaque`) with a one-value CHECK — not all-TEXT; unique `(subject, field, ordinal)`; `(network_id, field_def_id, id)` index |

A future feature (events, jobs, courses, skills) is `type_def` + `field_def` configuration plus `entity_field_value` rows — no new tables.

Additional WordPress-pattern stores, each with the same typed/indexed treatment:

| Table | WordPress analog | Notes |
|---|---|---|
| `setting` | `wp_options` / `wp_sitemeta` | One scoped settings store (`platform`/`network`/`site`); keys relational, values opaque config payloads; admin-edited via `/admin` |
| `term` + `entity_term` | `wp_terms` / `wp_term_relationships` | One hierarchical taxonomy serves tags, categories, and skills |
| `navigation`, `navigation_item` | nav menus | Per-Site menus with hierarchy |
| `site_theme_config` | theme mods | Versioned token/template payloads per Site |
| `site_redirect` | redirects | Per-Site path rules |
| `asset` | media library | Object-storage metadata |
| `post_revision` | revisions | Immutable content snapshots |
| `content_comment` | comments | Moderation states with scope index |

## Access Levels and the Unified Role Model

Four access levels, one role model:

| Level | Storage | Meaning |
|---|---|---|
| **guest** | — (no row) | Anonymous visitor; public reads only |
| **user** | `membership` row | Active member of the resolved Network; member-level actions (form submissions, own profile) require membership, not a role |
| **moderator** | `role_assignment` | Seeded per-Network `moderator` role (`cms.moderate`, `cms.content.read`, `admin.dashboard.read`) |
| **admin** | `role_assignment` | `network_administrator` / `site_administrator` / `platform_administrator` system roles |

One RBAC serves every scope — `role` (`scope_type` = platform/network/site/space), `role_permission`, `role_assignment`. Platform roles have `network_id NULL` and are invisible to tenant transactions; tenant assignments hang off the root membership so the Network boundary is structural. `permission_catalog` is the single capability registry, and `account_has_capability()` evaluates grants with deny precedence.

## Table Groups (45 tables)

### 1. Core tenancy (4)
`entity`, `network`, `site`, `site_domain` — `(LOWER(hostname), path_prefix)` is the unique Site address, the longest matching active path wins, and a Platform administrator can move a Site to another Network atomically.

### 2. Identity & sessions (5)
`account` (global; unique lower(username)), `user_identity`, `auth_challenge` (latest-active partial index), `auth_session` (central Account-scoped opaque SHA-256 token hashes), `auth_sso_ticket` (60-second, single-use, destination-bound cross-domain handoff).

### 3. RBAC & membership (6)
`permission_catalog`, `role`, `role_permission`, `space`, `membership` (one root per Account per Network; unique lower(member_slug) per Network; active-probe index), `role_assignment` (platform assignments carry no membership; composite FKs block cross-Network grants; scope validation triggers).

### 4. Dynamic engine & meta store (5)
`schema_def`, `profile_section_def`, `field_def`, `type_def`, `entity_field_value`.

### 5. Profile system (7)
`profile_schema_binding` (Platform base → Network extension, trigger-validated), `profile_section_policy`, `profile_field_policy`, `profile_field_visibility_option` (relational visibility sets with deferred constraint triggers), `profile_completion_rule`, `person_profile_value` (owner-only facts), `network_profile_value` (per-Network visibility projection; membership-validated). **Privacy boundary:** the person store is owner-only; the Network projection is the only tenant/public source.

### 6. CMS (8)
`post`, `post_revision`, `page_block`, `content_comment`, `navigation`, `navigation_item`, `site_theme_config`, `site_redirect`.

### 7. Taxonomy & media (3)
`term`, `entity_term`, `asset`.

### 8. Forms (1)
`form_submission` — an entity subtype (`kind='form_submission'`); answers live in `entity_field_value` keyed by the submission entity and typed by the form's configured schema.

### 9. Operations (6)
`setting`, `module_catalog` (signature-pinned), `module_installation`, `audit_log` (append-only trigger rejects mutation), `outbox_event` (durable SKIP LOCKED dispatch with retry/backoff), `search_document` (rebuildable FTS projection, GIN-indexed).

## Projections and Event Flow

`search_document` is the only read model and is rebuildable from `post`. Mutations emit `outbox_event` rows **in the same transaction** as the state change; the worker claims per Network with `SKIP LOCKED`, dispatches to registered handlers (`post.upserted` → search projection), and retries with exponential backoff. A projection handler deletes the row when the source post vanishes, so the index never serves phantom content.

## Roles, Runtime Boundary, and Pre-Tenant Views

- Migrations run as the bootstrap owner; the application connects through a separate non-superuser LOGIN role holding only the `app_runtime` NOLOGIN capability role (no schema ownership, no RLS bypass).
- Every application table has RLS **enabled and forced**; tenant transactions set `app.network_id`/`app.site_id`/`app.account_id` via `set_config` inside the transaction.
- Address resolution and outbox dispatch run before tenant context exists through two definer-owned security-barrier views (`active_site_domain_resolution`, `active_network_dispatch_scope`) that expose only routing/dispatch fields.

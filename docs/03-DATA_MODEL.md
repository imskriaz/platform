---
type: Data Model Reference
title: AlumniCommons Data Model
description: Conceptual relational domains, entity relationships, dynamic-content model, indexing strategy, and projections.
resource: ../services/api/db/migrations/
tags: [database, postgresql, migrations, sqlc, rls, schema]
status: active
---

# Data Model

> Forward PostgreSQL migrations in [`services/api/db/migrations`](../services/api/db/migrations/) and generated sqlc contracts are the only schema authority. This document explains concepts without duplicating an executable schema. The current verified runtime shape after migration 00010 is 52 tables with forced RLS on all 52.

## Overview

AlumniCommons uses a **dynamic data model** where features like events, jobs, and courses are configured types rather than separate tables. This keeps the schema stable while allowing admin-configured features.

## Mandatory Storage Rules

- Each mutable business fact has one authoritative table and column.
- Denormalized search, analytics, feed, rank, and reporting records are rebuildable projections with a documented source.
- Any value used for filtering, joining, sorting, permissions, uniqueness, aggregation, reporting, retention, or indexing uses a typed column.
- JSONB is limited to opaque whole-payload storage such as an immutable event body or a versioned block configuration that is not queried by internal keys.
- Important queries require representative `EXPLAIN (ANALYZE, BUFFERS)` evidence and purpose-built indexes; unused or overlapping indexes are removed.
- Schema changes remove replaced tables, columns, indexes, policies, and triggers after verification. The database does not retain compatibility structures.

## Table Groups

### 1. Platform & Tenancy

| Table | Purpose |
|-------|---------|
| `network` | Top-level tenant. Security boundary. Subscription holder. |
| `site` | Branded portal within a network. Theme via dynamic fields. |
| `site_domain` | Hostname routing. DNS handled externally. |
| `entity` | Universal identity for all addressable objects. |
| `type_def` | Tenant-defined subtypes (event, job, course, etc.). |
| `relation_type` | Definitions for dynamic relationships. |
| `entity_link` | Universal relationship instances. |

### 2. Identity & Access

| Table | Purpose |
|-------|---------|
| `app_user` | Global human account. |
| `user_identity` | Verified email/phone/WhatsApp. |
| `auth_challenge` | OTP, magic-link, verification challenges. |
| `auth_session` | Browser/mobile login sessions. |
| `refresh_token` | Rotating refresh tokens. |
| `space` | Organizations, communities, teams, groups. |
| `membership` | User membership in network/space. |
| `role` | Roles at network or space scope. |
| `role_permission` | Permission grants by stable key. |
| `role_assignment` | Time-limited role assignments. |

### 3. Dynamic Content

| Table | Purpose |
|-------|---------|
| `schema_def` | Versioned dynamic schemas. |
| `field_def` | Typed field definitions. |
| `entity_field_value` | Typed EAV store for dynamic values. |
| `post` | Universal content (articles, events, jobs, etc.). |
| `term` | Hierarchical options/topics/tags. |
| `page_block` | Page-builder tree nodes. |
| `form_submission` | Non-publishable submissions. |
| `schedule` | Reusable schedules (events, lessons, etc.). |

### 4. Workflow

| Table | Purpose |
|-------|---------|
| `workflow_def` | Workflow definitions (approvals, automation). |
| `workflow_state` | Explicit states with metadata. |
| `workflow_transition` | Allowed state transitions. |
| `workflow_instance` | Runtime workflow for one subject. |

### 5. Storage & Search

| Table | Purpose |
|-------|---------|
| `location` | Normalized addresses (PostGIS). |
| `entity_location` | Labeled address attachments. |
| `asset` | Object-store file metadata. |
| `search_document` | Rebuildable search projection. |

### 6. Social & Messaging

| Table | Purpose |
|-------|---------|
| `activity` | User-facing activity feed items. |
| `thread` | Conversation containers. |
| `thread_member` | Thread membership + read cursor. |
| `message` | Persisted messages. |
| `notification` | Recipient-specific notifications. |
| `device_token` | Push notification tokens. |

### 7. Commerce

| Table | Purpose |
|-------|---------|
| `offer` | Purchasable/promotional offers. |
| `inventory_balance` | Stock/capacity per offer. |
| `cart` | Active user carts. |
| `cart_item` | Cart line items. |
| `commerce_order` | Immutable order headers. |
| `commerce_order_item` | Immutable order lines. |
| `order_address_snapshot` | Immutable address copies. |
| `payment` | Payment/refund records. |
| `subscription` | Recurring billing contracts. |
| `entitlement_grant` | Access/limit benefits. |
| `credential` | Cards, tickets, certificates. |

### 8. Operations

| Table | Purpose |
|-------|---------|
| `point_ledger` | Append-only point movements. |
| `user_rank` | Rebuildable rank projection. |
| `metric_daily` | Daily aggregates for reports. |
| `action_run` | Tool/AI execution audit. |
| `audit_log` | Compliance audit trail. |
| `outbox_event` | Transactional domain events. |
| `idempotency_record` | Deduplication records. |
| `provider_webhook_event` | External webhook inbox. |

## Key Relationships

```
network (1) ──── (many) site
network (1) ──── (many) app_user (via membership)
network (1) ──── (many) post
network (1) ──── (many) space

site (1) ──── (many) site_domain
site (1) ──── (many) post (where site context matters)

app_user (1) ──── (many) membership
app_user (1) ──── (many) user_identity

post (1) ──── (many) entity_field_value
post (1) ──── (many) entity_link (as source or target)

entity (1) ──── (1) post | space | app_user | asset | ...
```

## Dynamic Content Model

### How Features Are Configured

Instead of dedicated tables for events, jobs, courses:

```
1. Create type_def: "job_listing"
2. Create schema_def: "Job Schema v1"
3. Create field_def entries:
   - title (text, required)
   - company (text, required)
   - salary_min (number)
   - salary_max (number)
   - location (location)
   - remote (boolean)
4. Create post with type = "job_listing"
5. Store values in entity_field_value
```

### Example: Job Application

```
User applies to job:
1. Create entity_link:
   - source: user entity
   - target: job post entity
   - relation_type: "applied_to"
2. Create form_submission:
   - Resume, cover letter answers
3. Create workflow_instance:
   - States: submitted → reviewed → interview → offer/hired/rejected
```

## JSONB Policy

**Use typed columns for:**
- Values that are filtered, sorted, or joined
- Values that are validated or authorized
- Values used in reports

**JSONB only for:**
- Outbox event payloads (opaque)
- Webhook evidence (opaque)
- Audit before/after snapshots (opaque)

## Indexing Strategy

| Query Pattern | Index |
|---------------|-------|
| Network-scoped queries | `(network_id, ...)` |
| Platform-wide time reports | `(created_at, network_id)` |
| Site content | `(site_id, type_id, status)` |
| User activity | `(network_id, user_id, created_at)` |
| Search | GIN on `search_document` |

## Projections (Rebuildable)

These tables can be rebuilt from source data:
- `search_document` - from posts, users, spaces
- `user_rank` - from point_ledger
- `metric_daily` - from outbox_events + reconciliation

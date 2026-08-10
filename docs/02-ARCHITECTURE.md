---
type: Architecture Reference
title: AlumniCommons Technical Architecture
description: Target modular-monolith architecture, tenant request flow, event model, caching, realtime, storage, search, and security.
tags: [architecture, backend, tenancy, security, events]
status: draft
---

# Technical Architecture

## System Overview

AlumniCommons is a **modular monolith** with independently deployable processes from one repository.

```
┌─────────────────────────────────────────────────────────────────┐
│                        Clients                                   │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐ │
│  │  Next.js    │  │    Expo     │  │   Admin (WordPress-like)│ │
│  │  Web App    │  │  Mobile App │  │   (part of Next.js)     │ │
│  └──────┬──────┘  └──────┬──────┘  └───────────┬─────────────┘ │
└─────────┼────────────────┼─────────────────────┼───────────────┘
          │                │                     │
          ▼                ▼                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                     Go Fiber API                                 │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  Transport Layer (HTTP handlers, auth, serialization)       ││
│  ├─────────────────────────────────────────────────────────────┤│
│  │  Application Layer (commands, queries)                      ││
│  ├─────────────────────────────────────────────────────────────┤│
│  │  Domain Layer (business rules, validation)                  ││
│  ├─────────────────────────────────────────────────────────────┤│
│  │  Repository Layer (sqlc, PostgreSQL)                        ││
│  └─────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
          │                │                     │
          ▼                ▼                     ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────────────────┐
│  PostgreSQL  │  │    Valkey    │  │ Durable Outbox Worker    │
│  (RLS, FTS)  │  │   (cache)    │  │  (outbox, notifications) │
└──────────────┘  └──────────────┘  └──────────────────────────┘
          │
          ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Supporting Services                           │
│  ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌─────────────────┐ │
│  │ Centrifugo│ │   MinIO   │ │  Gorush   │ │ Coturn (WebRTC) │ │
│  │(realtime) │ │ (storage) │ │  (push)   │ │                 │ │
│  └───────────┘ └───────────┘ └───────────┘ └─────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

## Multi-Tenancy

### Database Strategy
- **One shared PostgreSQL database**
- **One shared schema** (no per-network schemas)
- **Row-Level Security (RLS)** for isolation

### Request Flow
1. Resolve hostname + longest matching path prefix → `site_domain` → `site_id` + `network_id`
2. Authenticate the central Account session; load current Site/Network access from memberships and role assignments
3. Begin PostgreSQL transaction
4. `SET LOCAL app.network_id = ...`
5. `SET LOCAL app.user_id = ...`
6. Execute query (RLS enforces isolation)
7. Commit data + `outbox_event` together

### Isolation Rules
- Every tenant-owned row has `network_id`
- `site_id` only where site context matters
- Never trust client-supplied `network_id`
- RLS fails closed (no access by default)

## Event-Driven Side Effects

All meaningful actions write an `outbox_event` in the same transaction:

```
User Action → Domain Command → PostgreSQL Transaction
                                    ├── Domain data
                                    └── outbox_event
                                           │
                                           ▼ (after commit)
                             PostgreSQL Outbox Worker
                                           │
                    ┌──────────────────────┼──────────────────────┐
                    ▼                      ▼                      ▼
              Activity Feed         Notifications          Search Index
```

### What Creates Events
- Content create/update/delete
- Membership changes
- Applications, enrollments
- Orders, payments
- Workflow transitions

### What Does NOT Create Events
- Autosaves, drafts
- Cache invalidation
- Search indexing
- Internal retries

## Caching Strategy

| Data | Cache | TTL |
|------|-------|-----|
| Hostname → site resolution | Valkey | 5 min |
| User session | Valkey | Session |
| Rate limits | Valkey | Sliding window |
| Presence (online status) | Valkey | Realtime |
| Query results | TanStack Query | Client-side |

**Rule**: Database is source of truth. Cache is ephemeral.

## Realtime

- **Centrifugo** handles WebSocket connections
- Publications happen **after** database commit via outbox
- Channels are authorized per user/network/site
- Presence for online status

## File Storage

- **MinIO** (S3-compatible)
- Presigned uploads for direct client → storage
- Private buckets with signed URLs
- Image variants generated async

## Search

- **PostgreSQL FTS** (full-text search) as default
- `search_document` is a rebuildable projection
- pg_trgm for fuzzy matching
- PostGIS for location-based search

## AI Integration

AI is not a separate silo:
- Agent/prompt definitions = posts
- Triggers/policies = workflows
- Executions = `action_run` records
- Protected changes require human approval
- AI uses normal authorized commands

## Security

- Passwordless auth (OTP, magic links)
- Short-lived access tokens + rotating refresh tokens
- Rate limiting by IP, user, network, action
- CSRF protection for cookie auth
- Strict CORS allowlists
- Input validation at API + database level
- No executable code stored in database

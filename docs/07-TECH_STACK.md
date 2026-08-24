---
type: Technical Reference
title: AlumniCommons Technology Stack
status: implemented
---

# Technology Stack

| Layer | Technology and authority |
|---|---|
| Database | PostgreSQL, Node.js migration runner, forced RLS |
| Query implementation | Typed, tested `pg` repositories under `api/src/core` |
| API | Node.js and TypeScript under root `/api`, organized under reusable core and module boundaries |
| HTTP contract | OpenAPI 3.1, shared by web and future mobile clients |
| Web | Next.js App Router, React, TypeScript, Tailwind CSS, shared UI packages |
| Mobile | Target Expo client consuming the same generated OpenAPI contract |
| Development entrypoint | Next.js Node.js process directly; PostgreSQL is the only required dependency |
| Production-mode local entrypoint | Next.js Node.js monolith serving pages and `/api/v1` directly |
| Observability | Request identifiers and structured, protected server-side failure logging |

The table describes the active Node.js runtime. All authoritative OpenAPI operations pass the parity gate, and the replaced Go implementation is no longer part of the repository.

## API and authentication

The API is versioned, stateless at the HTTP layer, and validates bounded inputs. Collections use deterministic bounded pagination. Errors use a consistent structured representation. Retryable writes must declare idempotency behavior.

The same opaque session mechanism supports both clients. Web uses Secure, host-only, HttpOnly, SameSite cookies. Mobile uses `Authorization: Bearer` and secure device storage. Only token hashes are stored in `user_session`, and one user may have multiple sessions.

Passwordless verification and cross-domain browser authorization codes use generic `otp` rows instead of feature-specific state. Cross-domain codes are state- and PKCE-bound, target-scoped, hash-only, single-use, and valid for at most sixty seconds; redemption creates a new destination `user_session`. Notification transports use `channels`; notification lifecycle and the encrypted delivery outbox use `notifications`. The launcher-managed worker uses bounded concurrency, leases, retries, heartbeat readiness, and retention. There is no parallel SSO or delivery table.

## Generated code

Generated OpenAPI artifacts have one pinned input and a reproducible command. Generated types are consumed directly; handwritten duplicate transport models are not allowed. Drift checks, formatting, linting, type checking, tests, builds, migrations, and browser smoke tests are completion requirements.

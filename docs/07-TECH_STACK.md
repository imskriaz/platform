---
type: Technical Reference
title: AlumniCommons Technology Stack
status: implemented
---

# Technology Stack

| Layer | Technology and authority |
|---|---|
| Database | PostgreSQL, Goose migrations, forced RLS |
| Query contracts | sqlc generated from migrations and SQL queries |
| API | Go and Fiber, organized under `internal/core` and later `internal/modules` |
| HTTP contract | OpenAPI 3.1, shared by web and future mobile clients |
| Web | Next.js App Router, React, TypeScript, Tailwind CSS, shared UI packages |
| Mobile | Target Expo client consuming the same generated OpenAPI contract |
| Development entrypoint | Next.js Node.js process directly; PostgreSQL is the only required dependency |
| Production-mode local entrypoint | Caddy in front of web and the Go `/api/*` process until contract parity |
| Telemetry | OpenTelemetry wiring in the API |

The table describes the implemented transition state. The direct Node.js and PostgreSQL development foundation is implemented; the complete Node API remains a target until every operation passes the gates in [Node.js-only monolith migration plan](17-NODE_MONOLITH_RUNTIME.md).

## API and authentication

The API is versioned, stateless at the HTTP layer, and validates bounded inputs. Collections use deterministic bounded pagination. Errors use a consistent structured representation. Retryable writes must declare idempotency behavior.

The same opaque session mechanism supports both clients. Web uses Secure, host-only, HttpOnly, SameSite cookies. Mobile uses `Authorization: Bearer` and secure device storage. Only token hashes are stored in `user_session`, and one user may have multiple sessions.

Passwordless verification and cross-domain browser authorization codes use generic `otp` rows instead of feature-specific state. Cross-domain codes are state- and PKCE-bound, target-scoped, hash-only, single-use, and valid for at most sixty seconds; redemption creates a new destination `user_session`. Notification transports use `channels`; notification lifecycle uses `notifications`. There is no parallel SSO table or outbox worker.

## Generated code

Generated sqlc and OpenAPI artifacts must have one pinned input and a reproducible command. Generated types are consumed directly; handwritten duplicate transport models are not allowed. Drift checks, formatting, linting, type checking, tests, builds, migrations, and browser smoke tests are completion requirements.

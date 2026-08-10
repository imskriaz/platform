---
type: Architecture
title: AlumniCommons Architecture
status: implemented
---

# Architecture

AlumniCommons is a modular Go API with a Next.js web client and PostgreSQL. The backend is divided into `internal/core/...` primitives and future `internal/modules/...` product packages.

## Request path

1. Resolve the active Site and Network from the request hostname and path.
2. Authenticate an opaque session token from a Secure, HttpOnly web cookie or `Authorization: Bearer` for mobile.
3. Hash the supplied token and resolve the current `user_session`; raw session tokens are never persisted.
4. Establish transaction-local tenant and user context.
5. Authorize from resolved server state.
6. Execute a bounded, validated repository operation under forced RLS.
7. Return the response defined by the versioned OpenAPI contract.

## Core boundaries

- `tenancy`: network and site resolution
- `auth`: OTP authentication and independently revocable sessions
- `users`: user identity and user data
- `fields`: shared schema definitions and validation primitives
- `post`: posts, pages, blocks, taxonomy, and assets
- `channels`: notification transport configuration
- `notifications`: notification lifecycle and delivery records
- `packages`: module, theme, and language lifecycle
- `database` and `admin`: platform operations
- `observability`: request telemetry

Profile and form behavior is intentionally not implemented inside core. Later modules register one small entry point and consume core contracts directly.

## Reliability rules

HTTP handlers are stateless. Collection endpoints use deterministic bounded pagination. Errors use one structured contract. Retried commands must have explicit idempotency semantics. Notification delivery can be processed from durable `notifications` state; there is no generic outbox or separate worker authority in the current core.

OpenAPI is the HTTP source of truth for both web and mobile. PostgreSQL migrations and generated sqlc code are the executable database source of truth.

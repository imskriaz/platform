---
type: Architecture
title: AlumniCommons Architecture
status: implemented
---

# Architecture

AlumniCommons currently has a complete Go API with a Next.js web client and PostgreSQL. The Node.js-only development foundation serves the web application, health checks, readiness, Site information, OTP authentication, independently revocable browser/mobile sessions, and the single-use cross-Site browser handoff from one Next.js process. Durable Go primitives remain under `internal/core/...` until their Node replacements pass contract parity.

The production-mode runtime remains authoritative here. The direct Node.js development path is implemented, but the complete Node.js-only monolith is still the clean-cutover target in [Node.js-only monolith migration plan](17-NODE_MONOLITH_RUNTIME.md).

## Request path

1. Resolve the active Site and Network from the request's effective scheme, authority, and path against `sites.url` and canonical URL aliases.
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
- `packages`: the shared module, theme, and language lifecycle authority
- `database` and `admin`: platform operations
- `observability`: request telemetry

Profile behavior is a future core capability under `internal/core/profile`, not a module. It will compose the core field engine and persist values only through `user_data`. Forms remains a future module under `internal/modules/forms`; it will register one small entry point and consume core contracts directly.

## Module host

The host uses one immutable catalog compiled into the API binary to declare which package implementations are available. The database does not discover code and does not store manifests, dependencies, implementation versions, routes, or installation artifacts. Its existing `packages` table remains the sole scoped lifecycle authority. The current baseline contains 32 application tables.

Each backend module belongs under `services/api/internal/modules/<module>/`. Its small registration entry point wires independently separated routes, service, repository, validation, types, and tests where those responsibilities apply. Routes are registered once during boot and use an indexed request-time lifecycle gate. This avoids per-tenant module processes, dynamic loading, and an unbounded activation cache.

Catalog validation is fail-fast before the server listens: invalid or duplicate manifests, unsupported host-contract versions, missing dependencies, dependency cycles, and route-registration conflicts reject boot. Once boot succeeds, an unavailable or failing module request fails closed without changing lifecycle state or disabling unrelated modules. See [Module system](11-MODULE_SYSTEM.md) for the complete contract.

Module lifecycle resolution follows Network ownership rather than generic nearest-row override. If a module is enabled at Network scope, it is forced active for every Site in that Network and Site rows cannot override it. Otherwise, a Site may activate the module only when its manifest allows Site scope. `/admin/packages`, `/admin/network/packages`, and `/admin/platform/packages` are the canonical lifecycle surfaces, and all three share Modules, Themes, and Languages filters bounded by each manifest's supported scopes.

Browser cookies remain host-only and therefore are never shared between unrelated Site domains. Login, registration, authorization, and exchange remain on the participating Sites' `/login` or `/register` routes; the Platform URL is never exposed as an authentication step. A target Site stores signed state and a PKCE verifier in a short-lived HttpOnly cookie, then asks the authenticated source Site to authorize the exact active destination and current user access. The source creates a target-scoped one-use `otp` challenge and returns only its short-lived authorization code. The target atomically consumes that challenge and creates a fresh local `user_session`; existing session tokens never enter URLs.

## Reliability rules

HTTP handlers are stateless. Collection endpoints use deterministic bounded pagination. Errors use one structured contract. Retried commands must have explicit idempotency semantics. Notification delivery can be processed from durable `notifications` state; there is no generic outbox or separate worker authority in the current core.

OpenAPI is the HTTP source of truth for both web and mobile. PostgreSQL migrations and generated sqlc code are the executable database source of truth.

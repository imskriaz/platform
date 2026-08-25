---
type: Architecture
title: AlumniCommons Architecture
status: implemented
---

# Architecture

AlumniCommons runs a Node.js monolith with a Next.js web client and PostgreSQL. The Node API serves the web application, health checks, readiness, Site information, authentication, public resources, administration, and the versioned API from one process.

The same direct Node.js application path is authoritative for development and production-mode operation. The completed clean cutover is recorded in [Node.js-only monolith migration plan](17-NODE_MONOLITH_RUNTIME.md).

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
- `auth`: phone and email OTP or password authentication with independently revocable sessions
- `users`: user identity and user data
- `fields`: shared schema definitions and validation primitives
- `post`: posts, pages, blocks, taxonomy, and assets
- `channels`: notification transport configuration
- `notifications`: notification lifecycle and delivery records
- `packages`: the shared module, theme, and language lifecycle authority
- `database` and `admin`: platform operations
- `observability`: request telemetry

Profile is a registered module under `api/src/modules/profile`. It owns Member Types plus Profile-specific administration and presentation while consuming the reusable core field engine. Its administration contract stores Platform and Network-owned definitions in `field_groups` and `fields`, with sparse Network behavior overrides in `field_meta`. Definitions compose through the Network ancestor chain and overrides target immutable IDs, so parent renames do not break descendant mappings. The runtime-neutral `@alumnicommons/field` owns the nested definition, source, validation, and condition contracts. Reusable feed primitives also belong in core when introduced; Profile may compose them without creating a private feed authority. Member Profile rendering and value mutation remain a later stage and will persist values only through global field rows in `user_data`. Forms is registered under `api/src/modules/forms` and consumes the same shared field contracts. Membership plans and membership lifecycle behavior are registered separately under `api/src/modules/memberships`, use core Users and Roles, and are exposed at Network scope only when effectively enabled. Profile Types and Fields may enrich Membership eligibility while Profile is active but are not required to run Memberships.

## Module host

The central Marketplace is the availability authority for third-party Modules and Themes. Its independently installable application lives at `/packages/marketplace` while kept in this repository, and is publicly hosted only at `https://market.alumnicommons.com` with no public port. The service binds privately to `http://127.0.0.1:3010`; the public reverse proxy terminates HTTPS and forwards to that listener. Marketplace directory pages, search API, publishing, review, downloads, artifacts, and persistence remain outside the distributable main application. The main application contains only the central-Marketplace client needed to search and install an exact approved release; its existing `packages` table remains solely responsible for local scoped activation after installation. A signed-in Platform Network member may submit centrally only while assigned the configured active Marketplace submitter Member Type (initially Developer); ordinary users and Tenant Members are not submitters by default.

Built-in backend modules belong under `api/src/modules/<module>/`; installed third-party packages use the same versioned manifest and registration contracts from integrity-verified release directories. Submission and approval never execute code. Installation stages an exact approved release for controlled startup, where the host verifies and registers it before freezing the catalog. Routes are registered once during boot and use an indexed request-time lifecycle gate; there are no per-tenant module processes or unbounded activation caches.

Catalog validation is fail-fast before the server listens: invalid or duplicate manifests, unsupported host-contract versions, missing dependencies, dependency cycles, and route-registration conflicts reject boot. Once boot succeeds, an unavailable or failing module request fails closed without changing lifecycle state or disabling unrelated modules. See [Module system](11-MODULE_SYSTEM.md) for the complete contract.

Every package type uses the same nearest permitted explicit state: Site, current or ancestor Network, then Platform, with disabled as the safe default. A higher enabled state becomes the inherited default, and a lower scope may explicitly enable or disable only when the manifest permits that scope. `/admin/packages`, `/admin/network/packages`, and `/admin/platform/packages` are the canonical lifecycle surfaces, and all three share Modules, Themes, and Languages filters bounded by each manifest's supported scopes.

Browser cookies remain host-only and therefore are never shared between unrelated Site domains. Login, registration, authorization, and exchange remain on the participating Sites' `/login` or `/register` routes; the Platform URL is never exposed as an authentication step. A target Site stores signed state and a PKCE verifier in a short-lived HttpOnly cookie, then asks the authenticated source Site to authorize the exact active destination and current user access. The source creates a target-scoped one-use `otp` challenge and returns only its short-lived authorization code. The target atomically consumes that challenge and creates a fresh local `user_session`; existing session tokens never enter URLs.

## Reliability rules

HTTP handlers are stateless. Collection endpoints use deterministic bounded pagination. Errors use one structured contract. Retried commands must have explicit idempotency semantics.

Implemented notification delivery uses `send_notification` as the canonical Core entry point, with WordPress-shaped `wp_mail`, `wp_sms`, and `wp_whatsapp` helpers. `channels` and `channel_meta` own effective Platform defaults and exact Network rows resolved through the ancestor chain; the nearest Network row wins. `notifications` and `notification_meta` form the durable encrypted outbox. A single bounded worker claims leased deliveries fairly across Networks, retries transient failures with capped exponential backoff and jitter, recovers expired leases, and removes terminal delivery-only records after retention. Package transports register owned drivers into the same frozen registry and are usable only while their effective package lifecycle is enabled. The pre-enqueue Core filter runs before validation and request hashing so extensions cannot bypass the canonical validation or idempotency contract.

The optional `whatsapp-baileys` community Marketplace package registers its managed notification driver and connection provider through the same installed-package bootstrap used by the API and notification worker; Core and web do not import Baileys package code. Platform or Network administrators explicitly install and activate the package, then link a WhatsApp device through Core's provider-driven connection UI using a short-lived QR or pairing code. Pairing material stays in process memory and is returned only by the initiating response. Encrypted credentials and Signal keys use the generic, driver-namespaced, bounded `channel_meta` managed-state authority under the notification credential key ring. Channel status is the sole durable linked-state authority, and only the pairing workflow may enable it. Delivery uses deterministic message identifiers, bounded socket and queue concurrency, and tightly scoped state-write policy. Baileys loads lazily so installations that do not install and activate the package do not pay its runtime memory cost. The package is community-maintained and unofficial; Marketplace separation and review do not imply authorization or endorsement by WhatsApp.

OpenAPI is the HTTP source of truth for both web and mobile. PostgreSQL migrations under `api/db/migrations` are the executable schema source of truth.

---
type: Technology Reference
title: AlumniCommons Technology Stack
description: Defines approved architecture, backend, database, web, mobile, security, testing, and delivery technologies.
tags: [technology, standards, web, mobile, backend]
status: active
---

# Technology Stack

## Architecture Style

- **Modular monolith** first
- One shared PostgreSQL database and schema
- Separate Go API and worker processes from the same codebase
- Next.js web app for public sites, member area, and admin
- Expo React Native app for iOS/Android
- Event-driven side effects via the durable PostgreSQL transactional outbox
- No Kubernetes or microservices until measured pressure justifies

## Backend

| Concern | Technology |
|---------|------------|
| Language | Go 1.26.x; repository toolchain 1.26.5 |
| HTTP Framework | Fiber 3.4.0 with thin transport handlers |
| Database Driver | pgx 5.10.0 and pgxpool |
| SQL Generation | sqlc 1.31.1 generated pgx/v5 queries; no ORM |
| Migrations | Goose (forward-only reviewed SQL) |
| API Contract | OpenAPI 3.1 with pinned ogen 1.20.3 Go contracts and openapi-typescript 7.13.0 TypeScript contracts; both drift-checked |
| Validation | Go domain validators + generated API validation |
| Background Jobs | Durable PostgreSQL outbox worker using atomic `SKIP LOCKED` claims, stale-lock recovery, bounded retries, and explicit handlers |
| Cache | Valkey (Redis protocol; cache, rate limits, locks, presence) |
| Realtime | Centrifugo (authorized channels, post-commit publications) |
| File Storage | MinIO (S3-compatible, presigned uploads, private buckets) |
| Push | Gorush (FCM + APNs) |
| Calls | WebRTC + Coturn (STUN/TURN) |
| Search | PostgreSQL FTS + pg_trgm; PostGIS available from `template_postgis` for geo queries (approved, unused by current application code) |
| AI | Provider adapters behind one Go interface |
| Observability | OpenTelemetry Go 1.45.0 with OTLP HTTP export and Fiber server spans; metrics and log correlation remain targets |

### Backend Layering

```
Transport (Fiber handlers)
    → Application (commands, queries)
        → Domain (business rules, validation)
            → Repository (sqlc, PostgreSQL)
                → Transaction + outbox_event
```

**Rule**: Transport code parses/authenticates/serializes only. Domain logic lives in domain layer.

## Database

- **PostgreSQL 18.4** is the source of truth; local/runtime image is `postgis/postgis:18-3.6`
- PostGIS 3.6.4 is available from `template_postgis`; the current application database enables `pg_trgm`
- BIGINT identifiers are the current canonical contract
- RLS is enabled and forced on every tenant-owned table
- Trusted transactions set `app.network_id`, `app.site_id`, and `app.account_id`; missing scope fails closed
- A non-superuser `app_runtime` role serves the API/worker; the separate bootstrap login owns schema/migrations and is never used by application processes
- Active hostname and worker-scope discovery use minimal definer-owned security-barrier views; direct tenant-table access remains forced-RLS protected
- Typed columns for queried data; JSONB only for opaque payloads
- Rebuildable projections: `search_document`, `user_rank`, `metric_daily`
- Time-partition only measured append-heavy tables
- PgBouncer when connection pressure requires it
- Read replicas before considering tenant sharding

## Web Application

| Concern | Technology |
|---------|------------|
| Runtime | Node.js 24.18.0 LTS |
| Framework | Next.js 16.3.0 App Router |
| View Layer | React and React DOM 19.2.8 |
| Language | TypeScript 7.0.2 in strict mode |
| Lint | ESLint 10.8.0; typescript-eslint 8.66.0 isolated on its supported TypeScript compiler API |
| Workspace | pnpm 11.20.0 and Turbo 2.10.8 |
| UI Foundation | Shadcn UI + Radix primitives |
| Styling | Tailwind CSS v4 + CSS variables + design tokens |
| Component Variants | class-variance-authority (cva) |
| Class Merging | clsx + tailwind-merge |
| Icons | Lucide React |
| Server Data | Server Components where practical |
| Client Data/Cache | TanStack Query |
| Tables | TanStack Table + TanStack Virtual |
| Forms | React Hook Form + Zod |
| API Client | Generated TypeScript client from OpenAPI |
| Rich Text | Tiptap (sanitized Markdown/HTML) |
| Page Builder | dnd-kit + controlled block registry |
| Charts | Recharts (Shadcn Chart) |
| Dates | date-fns |
| i18n | next-intl |
| Maps | MapLibre GL |
| Testing | Vitest, React Testing Library, Playwright, axe |

### Web Rendering Rules

- Public SEO pages: Server Components + cached server queries
- Auth/dashboards/editors/chat: Client components where interaction requires
- URL state for filters, pagination, directory searches
- TanStack Query for remote client state
- Zustand for local editor/realtime ephemeral only
- Feature code imports platform UI wrappers, not raw Shadcn

## Shadcn UI Architecture

```
apps/web/components/ui/    → Copied Shadcn primitives (close to upstream)
packages/ui/               → Platform wrappers, tokens, composed patterns
apps/web/features/         → Feature components consuming packages/ui
```

### Rules

1. Keep Shadcn primitives close to upstream
2. Product defaults, permissions, loading states go in wrappers
3. CSS variables for brand/site themes
4. No arbitrary Tailwind classes from database
5. Block types map to allowlisted React components
6. All interactive components need keyboard nav, focus, labels
7. Skeleton, empty, error, forbidden, offline states consistently
8. Compact/comfortable density for admin tables
9. Test critical primitives after Shadcn updates
10. Web and mobile share tokens, not component source

## Mobile Application

| Concern | Technology |
|---------|------------|
| Framework | React Native with Expo |
| Navigation | Expo Router |
| Language | TypeScript (strict mode) |
| UI System | Gluestack UI |
| Styling | NativeWind (stable) |
| Remote Data | TanStack Query |
| Forms | React Hook Form + Zod |
| API Client | Same generated OpenAPI TypeScript package |
| Lists | Shopify FlashList |
| Animation | React Native Reanimated |
| Gestures | React Native Gesture Handler |
| Secrets | Expo SecureStore |
| Local Drafts | Expo SQLite (offline-capable drafts/queues) |
| Push | Gorush via device tokens |
| Realtime | Centrifugo client |
| Calls | react-native-webrtc + Coturn |
| Testing | Jest, React Native Testing Library, Maestro |

**Rule**: Mobile offline data is never the source of truth. Sync requires idempotency keys + conflict handling.

## Shared TypeScript Packages

pnpm workspace + Turborepo:

| Package | Purpose |
|---------|---------|
| `@alumnicommons/api-client` | Generated OpenAPI types and clients |
| `@alumnicommons/ui` | Web wrappers around Shadcn UI |
| `@alumnicommons/design-tokens` | Color, spacing, typography tokens (web + mobile) |
| `@alumnicommons/validation` | Zod schemas mirrored from API contracts |
| `@alumnicommons/config` | ESLint, Tailwind, testing presets |

**Rule**: Never share server authorization logic with clients. Client checks improve UX only; Go API is authoritative.

## Authentication & Security

- Passwordless: email/SMS/WhatsApp OTP + magic links
- Passkeys/WebAuthn optional without changing session storage
- Short-lived access tokens + rotating refresh token families
- Refresh reuse detection revokes the family
- HttpOnly, SameSite cookies for web sessions
- Expo SecureStore for mobile refresh credentials
- Rate limits by IP, identity, user, network, action key
- CSRF protection for cookie-authenticated mutations
- Strict CORS allowlists
- Content Security Policy + trusted upload/download origins
- Sanitized Markdown/HTML, no stored executable scripts
- File MIME verification, checksum validation, malware scanning
- Secrets in deployment files or secret manager, never in DB settings
- Sensitive logs/traces redacted

## Testing & Quality

### Go
- `go test` for unit/package tests
- Testcontainers for PostgreSQL, Valkey, integration tests
- sqlc compilation + migration smoke tests in CI
- RLS cross-tenant tests mandatory
- Race detector for concurrency-sensitive packages
- golangci-lint, staticcheck, govulncheck

### Web
- TypeScript strict compilation
- ESLint + Prettier
- Vitest + React Testing Library
- Playwright for auth, onboarding, content, checkout, workflow, admin
- axe accessibility tests

### Mobile
- TypeScript strict compilation
- Jest + React Native Testing Library
- Maestro smoke/critical-journey tests

### Performance
- k6 for API/load scenarios
- PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)` for important queries
- pg_stat_statements for query observation
- Lighthouse for public web pages
- Bundle-size and slow-screen budgets

## Delivery & Operations

| Concern | Technology |
|---------|------------|
| Source Control | GitHub |
| CI/CD | GitHub Actions |
| Package Manager | pnpm |
| Monorepo Runner | Turborepo |
| Reverse Proxy/TLS | Nginx via aaPanel (config in source control) |
| Process Supervision | systemd or Supervisor |
| Service Containers | Docker Compose (MinIO, Centrifugo, Coturn, Gorush) |
| Database/Cache | Native PostgreSQL + Valkey on Ubuntu initially |
| Database Backup | pgBackRest + WAL archiving + tested PITR |
| File Backup | MinIO versioning + off-host replication |
| Metrics | Prometheus |
| Dashboards | Grafana |
| Logs | Structured JSON; Loki when centralized search needed |
| Traces | OpenTelemetry Collector + Tempo/OTLP backend |
| Error Tracking | Sentry-compatible |
| Security Scanning | Trivy, govulncheck, dependency audits |

## Version Policy

- Pin exact versions in lockfiles and deployment manifests
- Use clean upgrades with no deprecated routes, compatibility wrappers, fallback variables, or dual implementation paths
- Upgrade one infrastructure component at a time
- Keep PostgreSQL on supported major version
- Avoid prerelease packages in production
- Automate dependency update PRs, never auto-deploy major upgrades

## TypeScript 7 Lint Boundary

TypeScript 7.0.2 performs application type checking and the Next.js production build. As of this verification, typescript-eslint 8.66.0 does not declare support for the TypeScript 7 compiler API. ESLint therefore resolves typescript-eslint against an isolated supported TypeScript tool package, while all application code is checked by the TypeScript 7 CLI. This is a build-tool boundary, not a legacy application compatibility path. Native TypeScript 7 parser integration remains blocked on an upstream typescript-eslint release and must not be reported as verified before its peer contract explicitly includes TypeScript 7.

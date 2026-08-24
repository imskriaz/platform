---
type: Product Specification
title: AlumniCommons Product Flows
status: target
---

# Product Flows

This document separates verified foundation flows from later product targets. It does not claim WordPress or professional-network parity.

## Implemented foundation flows

### Resolve and authenticate

1. Resolve Site and Network from the effective request URL.
2. Create an `otp` challenge for a typed purpose, recipient, and channel.
3. Verify expiry and bounded attempts, then consume the challenge once.
4. Create an independent `user_session` and return the transport appropriate to the client: Secure, HttpOnly cookie for web or opaque Bearer token for mobile.
5. Resolve every protected request from tenant, user, and session state on the server.

### Continue a browser session on another Site domain

1. The destination Site validates a local return path and stores signed state plus a PKCE verifier in a short-lived host-only HttpOnly cookie.
2. The destination sends the browser to the source Site `/login` route; the Platform URL is never shown during authentication.
3. If needed, the source Site performs the same common OTP login, then resolves the exact active destination and reauthorizes the user for its Network.
4. The source creates a target-scoped `session_handoff` row in `otp` with a hash-only code, one attempt, and at most sixty seconds of lifetime.
5. The destination verifies state, target scope, and the PKCE binding, atomically consumes the challenge, creates a fresh `user_session`, removes the code from the browser URL, and returns only to the validated local path.

### Publish content

1. Validate the request against the shared OpenAPI contract.
2. Authorize within the resolved tenant.
3. Persist the `post` and any extension values in `post_meta`.
4. Compose pages from `page_block` and taxonomy from `term_relationship`.
5. Derive navigation in code from content, terms, settings, and theme rules.

### Notify

1. Require the authenticated principal and resolved Site for every inbox operation.
2. List only the recipient's Network notifications that are Network-wide or belong to the resolved Site, using bounded keyset pagination.
3. Keep unread count, read time, archive time, and optimistic revision on the authoritative `notifications` record.
4. Apply exact read, unread, and archived states; mark all read only through the client's observed notification ID so concurrently newer items remain unread.
5. Expose only safe member content and local action paths. Keep channel, driver, delivery, internal type, and provider metadata out of the member API.

Implemented delivery resolves effective Platform and Network channels, reserves producer idempotency durably, seals delivery payloads, and processes bounded leased batches through package-aware drivers. Retries reuse a deterministic provider key, transient failures use capped exponential backoff with jitter, permanent failures stop, expired leases recover, and terminal delivery-only records expire after retention. The sole authorities remain `channels`, `channel_meta`, `notifications`, and `notification_meta`.

### Define fields and collect submissions

1. Platform and Network administrators manage Profile field definitions through the shared field schema at the standalone People routes `/admin/platform/profile-fields` and `/admin/network/profile-fields`.
2. Active Forms module routes use that same field engine for definitions and validation.
3. Forms retain lifecycle and presentation in `form` and `form_meta`; immutable non-profile answers are stored only in `form_data`.

### Manage memberships

1. Platform and Network administrators manage their scope-owned Member Types as a People capability.
2. The Memberships module exposes Membership plans and Memberships in the Network People group only while it is effectively enabled for that Network.
3. Platform administrators manage Network subscriptions from Platform Operations; a Network administration menu never claims that Platform-owned responsibility.

Verified 2026-08-24 through SmartOfficeChrome on `Windows PC 190E`: the Platform Sites list and revised grouped navigation rendered at a 1600px desktop viewport; Network Profile fields and its grouped People navigation rendered at a 390px mobile viewport; and every Member Types, Profile fields, Membership plans, Memberships, and Network subscriptions route rendered its canonical heading.

## Approved next capabilities

- Member Profile rendering and value mutation using the global `user_data` authority
- Package-managed presentation and localization using `packages` types `theme` and `language`

Mobile is a client of the same API, not a separate backend. Future capabilities must extend the shared contract and generic primitives without compatibility aliases or parallel schemas.

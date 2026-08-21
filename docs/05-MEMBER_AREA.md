---
type: Product Specification
title: AlumniCommons User Area
status: target
---

# User Area

## Implemented foundation

The current web surface supports phone or email sign-in with either a one-time code or a password, the authenticated home, a user directory, and posts. The login page keeps these four paths behind two compact choices so only the fields needed for the selected path are visible. These features use the same OpenAPI contract intended for mobile clients.

One-time-code authentication uses a generic `otp` challenge, while password authentication verifies the hash and durable lockout state owned by `users`. Either successful method creates a new `user_session` rather than replacing another device session. Browser clients receive a Secure, host-only, HttpOnly, SameSite cookie; mobile clients receive the same opaque session token for secure device storage and send it as a Bearer token.

Because unrelated Site domains cannot share cookies, a target Site creates signed state and a PKCE verifier locally, the authenticated source Site confirms destination access and issues a target-scoped authorization code through `otp`, and the target consumes it once before minting its own cookie session. Every visible step remains on a participating Site `/login` route; the Platform URL is not part of login. The flow never moves an existing session token between domains.

## Profile definition foundation

Platform and Network Profile field-definition administration is implemented through the shared OpenAPI contract. Platform owns field identity, value type, grouping, steps, and defaults; a Network stores only sparse display, input, source, visibility, and condition overrides. The runtime-neutral field engine validates the bounded nested definition and evaluates the same condition operators and setting impacts for future render and access consumers.

Member Profile rendering and value mutation remain targets. They will use the effective schema from `api/src/core/profile` and save one global user-owned field value in `user_data`, reusable wherever that Platform field appears. The Forms module will reuse the same renderer and validation engine, saving non-profile submissions only to `form_data`.

Notifications will use `channels`, `channel_meta`, `notifications`, and `notification_meta`. Future email, WhatsApp, SMS, push, and in-app delivery must use this shared contract.

Later social, messaging, commerce, and organization capabilities require explicit approval and schema design; removed spaces and memberships are not part of the current implementation.

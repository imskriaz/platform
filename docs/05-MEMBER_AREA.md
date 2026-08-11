---
type: Product Specification
title: AlumniCommons User Area
status: target
---

# User Area

## Implemented foundation

The current web surface supports passwordless login, the authenticated home, a user directory, and posts. These features use the same OpenAPI contract intended for mobile clients.

Authentication begins with a generic `otp` challenge. Successful verification creates a new `user_session` rather than replacing another device session. Browser clients receive a Secure, host-only, HttpOnly, SameSite cookie; mobile clients receive the same opaque session token for secure device storage and send it as a Bearer token.

Because unrelated Site domains cannot share cookies, a target Site creates signed state and a PKCE verifier locally, the authenticated source Site confirms destination access and issues a target-scoped authorization code through `otp`, and the target consumes it once before minting its own cookie session. Every visible step remains on a participating Site `/login` route; the Platform URL is not part of login. The flow never moves an existing session token between domains.

## Next capabilities

Profiles and forms are targets, not current profile/form APIs. The core Profile capability will live under `internal/core/profile`, render `field_groups` and `fields`, and save user-owned values only to `user_data`. The Forms module will reuse the same renderer and validation engine, saving non-profile submissions only to `form_data`.

Notifications will use `channels`, `channel_meta`, `notifications`, and `notification_meta`. Future email, WhatsApp, SMS, push, and in-app delivery must use this shared contract.

Later social, messaging, commerce, and organization capabilities require explicit approval and schema design; removed spaces and memberships are not part of the current implementation.

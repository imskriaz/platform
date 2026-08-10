---
type: Product Specification
title: AlumniCommons Product Flows
status: target
---

# Product Flows

This document separates verified foundation flows from later product targets. It does not claim WordPress or professional-network parity.

## Implemented foundation flows

### Resolve and authenticate

1. Resolve Site and Network from the hostname and path.
2. Create an `otp` challenge for a typed purpose, recipient, and channel.
3. Verify expiry and bounded attempts, then consume the challenge once.
4. Create an independent `user_session` and return the transport appropriate to the client: Secure, HttpOnly cookie for web or opaque Bearer token for mobile.
5. Resolve every protected request from tenant, user, and session state on the server.

### Publish content

1. Validate the request against the shared OpenAPI contract.
2. Authorize within the resolved tenant.
3. Persist the `post` and any extension values in `post_meta`.
4. Compose pages from `page_block` and taxonomy from `term_relationship`.
5. Derive navigation in code from content, terms, settings, and theme rules.

### Notify

1. Resolve an enabled `channels` record for the required transport.
2. Create a durable `notifications` record with typed recipient, channel, and lifecycle state.
3. Store only non-queryable provider extensions in `notification_meta`.
4. Update delivery and read state on the authoritative notification.

## Approved next modules

- Profile: shared field schema, values in `user_data`
- Forms: shared field schema, definitions in `form`/`form_meta`, submissions in `form_data`
- Package-managed presentation and localization using `packages` types `theme` and `language`

Mobile is a client of the same API, not a separate backend. Future capabilities must extend the shared contract and generic primitives without compatibility aliases or parallel schemas.

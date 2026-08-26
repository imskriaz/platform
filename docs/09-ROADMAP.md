---
title: Roadmap
status: target
---

# Remaining roadmap

This file lists unfinished outcomes only. Code, migrations, OpenAPI, registries, and tests describe implemented behavior.

## Verification

- Verify the consolidated database baseline, forced RLS, critical constraints, and release-critical query plans.
- Keep OpenAPI generation and consumer parity drift-free.
- Complete authenticated desktop and mobile browser acceptance for Forms and the current Profiles and Memberships navigation.
- Verify clean-machine installation, backup, restore, provider delivery, and production scaling runbooks.

## Product work

- Render effective member Profiles and persist typed member values only in `user_data`.
- Add public post discussion after the published-post contract exposes the required Site-scoped thread data.
- Add push delivery through the existing notification channel contract.
- Build the mobile client from the shared OpenAPI and authentication contracts.

New business domains or durable authorities require explicit approval and must not be inferred from this list.

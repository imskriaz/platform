---
type: Roadmap
title: AlumniCommons Roadmap
status: target
---

# Roadmap

## 1. Compact core

- Verify the 28-table baseline, forced RLS, constraints, and critical query plans.
- Complete the versioned OpenAPI contract and consume generated types in web code.
- Verify multi-session cookie/Bearer authentication and generic OTP behavior.
- Verify admin, login, directory, posts, and database UI on desktop and mobile breakpoints.

## 2. Profile module

- Register a focused profile code module.
- Render definitions from `field_groups`, `fields`, and `field_meta`.
- Save profile values only in `user_data`.
- Extend the existing OpenAPI contract for both web and mobile.

## 3. Form module

- Register a focused form code module using the same field renderer and validator.
- Store definitions in `form` and `form_meta` and submissions in `form_data`.
- Add retry-safe submission semantics and notification integration.

## 4. Packages and clients

- Expand module and theme lifecycle through `packages`.
- Add language packages after the initial English package.
- Build the Expo mobile client from the same generated API types and authentication contract.

Additional social, messaging, commerce, and organization domains are deliberately outside the current schema and require explicit approval before new authorities are introduced.

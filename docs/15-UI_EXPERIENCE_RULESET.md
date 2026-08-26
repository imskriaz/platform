---
title: UI experience rules
status: active
---

# UI experience rules

Use semantic design tokens and shared primitives. Layer components as primitive → composed UI → feature view.

## Experience

- Lead with current state and one primary action; show only what completes the task, explains material risk, or enables recovery.
- Infer safe values from trusted context. Keep active scope, unsaved/conflict state, cost, privacy, permissions, deadlines, destructive effects, and consent visible.
- Put useful advanced controls and evidence one layer deeper; never hide a material consequence.
- Use plain localized language, familiar navigation, compact readable density, meaningful spacing, natural control widths, visible focus, and at least 44px touch targets.
- Use a focused modal for compact work and a page for complex, comparative, policy, or multi-step work. Confirm irreversible/material actions; keep reversible success quiet and recoverable.

## Administration

- Reuse the shared shell, header, Help, Screen Options, and list primitives.
- Order list work as heading/action, search, bulk actions/count, full-width data, then pagination. Keep stable compact rows; narrow tables become labeled cards or use bounded internal scrolling.
- Show navigation, switchers, and controls only when accessible and useful in the active scope.

## Acceptance

Every data view handles loading, active, empty, permission, stale/conflict, error, success, and applicable degraded states. Desktop and mobile browser evidence must confirm hierarchy, density, responsiveness, accessibility, no page overflow, the shortest common flow, and no change-caused console or network errors.

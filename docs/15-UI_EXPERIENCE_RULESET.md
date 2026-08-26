---
title: UI experience rules
status: active
---

# UI experience rules

Every interface must be compact, calm, accessible, responsive, and complete. Visible quality is part of correctness.

## Default experience

- Lead with the current state and one obvious next action.
- Show only what is needed to complete the task, understand material consequences, or recover from failure.
- Reuse trusted context and infer unambiguous values; do not ask twice.
- Keep cost, privacy, permissions, publication reach, deadlines, destructive effects, and legal consent visible before commitment.
- Put useful advanced controls, history, evidence, and diagnostics one layer deeper without hiding material facts.
- Use plain, action-oriented language and localize every application-owned string through the shared translation function.
- Keep active Platform, Network, or Site context and unsaved or conflicting state visible.

## Layout and interaction

- Use spacing only for hierarchy and task grouping. Avoid empty bands, stretched controls, and placeholder-like compositions.
- Keep controls naturally sized, readable, keyboard reachable, and at least 44px on touch layouts.
- Prefer familiar navigation and short task paths. Do not expose inaccessible, empty, or speculative destinations.
- Use a focused modal for compact, self-contained work. Use a separate page for complex editing, comparison, policy, or multi-step work.
- Keep one primary action. Separate destructive actions and confirm only irreversible or materially risky operations.
- Reversible actions should use undo, restore, trash, or quiet status feedback instead of blocking confirmation.
- Prevent horizontal page overflow. Tables may use their own bounded scroll region when necessary.

## Administration

- Reuse the shared administration shell, page header, screen options, help, and list primitives.
- Keep list pages dense: title and primary action, search, bulk actions with item count, full-width data, then pagination.
- Preserve compact rows and stable row geometry; row actions must not shift content when revealed.
- Compact view is the default. Narrow layouts become labeled cards; extended detail is optional through Screen Options.
- Show contextual switchers only when more than one usable choice exists.

## Required states

Every data-backed view must intentionally cover loading, success, useful empty, permission-bounded, stale/conflict, recoverable error, and applicable degraded/offline states.

## Acceptance

A UI change is complete only when browser evidence at desktop and mobile widths confirms:

- clear purpose, hierarchy, context, and primary action;
- compact readable density with no accidental overflow or dead space;
- working keyboard order, focus, labels, validation, and modal focus management;
- real loading, empty, permission, conflict, error, and success behavior;
- the shortest common flow without redundant navigation or data entry;
- no browser console or network errors caused by the change.

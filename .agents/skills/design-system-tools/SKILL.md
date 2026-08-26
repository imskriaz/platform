---
name: design-system-tools
description: Apply the repository design system to UI implementation and review using semantic tokens, Tailwind CSS v4, Shadcn UI, and Radix primitives.
---

# Design system

Before UI work, read `docs/15-UI_EXPERIENCE_RULESET.md`; it is the acceptance contract.

- Reuse semantic CSS-variable tokens and existing Tailwind v4/Shadcn/Radix primitives; do not introduce feature-local visual systems.
- Layer UI as primitive → composed component → feature view. Reuse shared lists, forms, dialogs, navigation, and states before adding components.
- Keep navigation scope-aware and group it after seven visible primary destinations.
- Every data view covers loading, active, empty, permission, and stale/error states.
- Verify affected desktop and mobile rendering, interaction, accessibility, overflow, console, and network behavior.

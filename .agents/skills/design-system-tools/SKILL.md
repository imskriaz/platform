---
name: design-system-tools
description: Best practices, tokens, and component guidelines for Shadcn UI, Tailwind CSS v4, and Radix primitives in the Nexus Platform.
---

# Design System Tools & Guidelines

## Core Principles
1. **Design Tokens**: Use semantic tokens for colors, spacing, typography, radii, and elevations defined in CSS variables (`index.css`).
2. **Component Layering**:
   - Primitives: Lower-level buttons, cards, dialogs, badges, inputs.
   - Composed UI: Data grids, dynamic forms, page blocks, navigation sidebars.
   - Feature Views: Feeds, profile pages, CMS builders, backend administrative panels.
3. **Tailwind CSS v4 Integration**:
   - Use standard utility classes matching the token definitions.
   - Support dark mode and sleek gradients (`from-teal-600`, `to-cyan-600`, `bg-slate-900`).
   - Smooth micro-animations (`transition-all`, `hover:scale-[1.01]`, focus rings).
4. **UI State Contracts**:
   - Every view must handle: Loading, Active/Interactive, Empty, Permission Bounded, and Stale/Error states gracefully.
5. **Compact and Calm Experience**:
   - Keep layouts information-dense but readable; compact list rows must not reduce legibility or interaction targets.
   - Present one obvious primary action and place rare or advanced controls in a secondary layer.
   - Use progressive disclosure, safe defaults, conditional fields, autosaved drafts, and focused modals/drawers to reduce user effort.
   - Keep Platform, Network, Site, and member menus role-aware, scope-specific, and limited to seven visible primary destinations before grouping.
   - Organize complex capabilities as Overview → Work Surface → Advanced Controls → Evidence and Recovery.
   - Use plain task language and never expose schema, tenant, database, or workflow-engine jargon to ordinary users.
   - Apply the Minimum Necessary Interface Test: show something only when it is needed to complete the task, understand risk, or recover from an exception.
   - Prefill or derive safe values from trusted context; never ask users to re-enter or re-verify information the system already knows.
   - Require confirmation only at real trust boundaries or for irreversible/material actions; keep reversible routine success quiet and provide undo/restore.
   - Hide irrelevant fields, internal identifiers, healthy system status, and non-actionable metrics from default views.
   - Be to the point: lead with outcome/current state and the next action; remove repeated or decorative explanation.
   - Layer transparency as Immediate → Explanation → Detail → Evidence. Keep costs, privacy, permissions, deadlines, destructive effects, and legal consent visible before commitment.
   - Progressive disclosure may reduce clutter but must never hide or soften a material consequence.
   - Every new feature must declare its layer, trigger, safe default, and permission boundary before adding UI or navigation.
   - Treat `docs/15-UI_EXPERIENCE_RULESET.md` as the mandatory acceptance contract for all UI work.

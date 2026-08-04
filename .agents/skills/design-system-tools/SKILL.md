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

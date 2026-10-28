# Form Builder UI polish plan

## Outcome

Make the Form Builder feel like a compact, professional authoring tool across
desktop and mobile. The editor, settings, Entries, preview, respondent view and
shared Profile/Post field hosts should share one visual hierarchy, interaction
model and responsive canvas. Every visible action remains accessible, durable,
and connected to its existing API effect.

The current framework trial uses Radix Themes in Form Builder with default
component sizes/tokens and no custom control skins. Core owns shared builder
behavior and layout; app-wide adoption requires rendered review of this trial.
Completion includes all affected consumers and the full rendered/recovery/resource
matrix; a recommendation or styling pass alone does not complete the goal.

This plan is the UI slice of the Forms goal. It retains Form data contracts,
feature permissions, storage, delivery, tenant routing and optional add-ons.
Shared contract defects that block rendered acceptance are prerequisites: repair
their owning authority and verify affected consumers, privacy and recovery.

## Design authority

- Radix Themes owns default control appearance in this trial; the existing
  appearance preference owns light/dark mode and Site tokens retain outer layout.
- Forms owns feature composition and copy; Core UI owns shared field rendering,
  controls, source states, repeats and validation presentation.
- `FormsHost` supplies navigation, shell, list and translation primitives. Do not
  create a second Forms-only shell or duplicate list/table implementation.
- One responsive canvas owns header, navigation, content, inspector and preview.
  Use named readability limits only for prose and focused controls.
- Use Radix Themes components directly in the builder trial with default sizing
  and tokens; retain Tailwind only for layout and interaction positioning.
  Do not add another component-library layer or duplicate component styles.
  Core owns shared builder behavior; feature layouts compose native controls.
  Settings use the library's Tabs with URL-preserved selection.
- Replace handwritten tab behavior with pinned Radix Tabs. Preserve controlled
  values, public Core exports, explicit panel names and inactive-page lifecycle;
  verify all consumers. Keep native form elements and details/summary disclosures
  where browser semantics already satisfy the interaction contract.
- Keep each real tab's hidden panel wrapper and ID stable while Radix unmounts
  inactive children. Navigation between routes uses links; filters without their
  own panels use labeled button groups. No trigger may reference a missing panel
  or panel label, including nested inspectors and shared Web consumers.

## Surfaces and files

| Surface | Primary files | Required result |
| --- | --- | --- |
| Forms list | `plugins/forms/src/browser/FormsWorkspace.tsx`, `web/src/features/FormsHost.tsx`, `web/src/components/admin-v2/AdminList.tsx` | Compact list toolbar, search/filter hierarchy, clear empty/loading/error states, responsive rows/cards, stable create/duplicate actions. |
| Builder shell | `FormEditorWorkspace.tsx`, `FormWorkspaceHeader.tsx`, `FormCreationDialog.tsx` | One compact sticky header, clear form/page context, one primary Save action, visible dirty/conflict/recovery status, URL-preserved sections. |
| Canvas and inspector | `core/ui/src/schema-form.tsx`, `form-adapters.tsx`, `field-schema-builder.tsx`, Forms browser builder components | Clear field/group/page hierarchy, predictable selection, full-width nested groups, default Radix controls, floating hover/focus actions, keyboard and touch parity, no overflow. |
| Settings | Forms settings components and `FormWorkspaceHeader.tsx` | Group related settings into concise disclosures; expose dependency state and consequences; align labels, controls and actions. |
| Entries | `FormSubmissionsWorkspace.tsx`, Forms host/list primitives | Fast scan table/cards, redaction/status hierarchy, filters/search/export placement, stable detail URL, readable empty/permission/error states. |
| Preview/respondent | `FormRespondentPreview.tsx`, `EmbeddedForm.tsx`, `PageFormBlock.tsx` | Author preview matches public behavior, clear progress/validation/confirmation states, no authoring controls leaking into respondent view. |
| Shared hosts | `MyProfileFieldsWorkspace.tsx`, `PostFieldsPanel.tsx`, Core UI field controls | Preserve shared semantics while matching compact spacing, source loading/error/retry, locked/read-only and unsaved recovery states. |
| Shared tab consumers | Asset picker, Database, Post categories, Notifications, Site/Language settings, User access and Help | Stable real panel IDs, scoped route links or native filters, lazy inactive children, pending-save locks and keyboard/focus parity. |

## Interaction model

1. **Orient:** header shows Form name, page/section, dirty state and the next
   safe action. Avoid repeated labels and competing primary buttons.
2. **Edit:** field cards expose one clear selected state and contextual actions;
   advanced configuration stays in disclosures or the inspector.
3. **Commit:** Save is disabled only when clean or unavailable, shows pending,
   success and conflict outcomes, and survives reload with the server revision.
4. **Recover:** failures retain local edits, identify the affected area and give
   Retry, Reload or Cancel without duplicate writes.
5. **Navigate:** page, settings, Entries and preview sections use stable URL
   state and preserve focus after Back, reload, dialog close and form switching.

## Visual system

- Use a restrained surface stack: page background, workspace surface, raised
  inspector/dialog, and one selected/active surface token.
- Keep typography to the existing type scale; use weight and spacing before
  extra borders or badges. Status uses semantic tones with text/icon meaning.
- Use native Radix spacing, sizing and focus treatment in the trial. Long labels
  and translated text wrap safely; touch actions remain explicitly reachable.
- Use one border/radius language per composition; avoid decorative shadows,
  gradients, arbitrary colors and page-specific geometry.
- Equivalent trial controls, cards and overlays use Radix's default corner roles;
  remove local corner overrides, including nested/selected surfaces.
- Make dense desktop layouts breathe on mobile by stacking groups and moving
  secondary actions into contextual menus, never by shrinking touch targets.
- Prefer a single aligned row whenever the actual container can fit its related
  labels, controls and actions. Reduce stacked labels, duplicate section chrome
  and nested padding across the builder, settings and shared hosts; wrap only
  when content or translations require it. Complete the layout/state review
  before implementation and keep the density rule in the shared authority.

## State matrix

Every changed surface must be checked in:

- loading, empty, populated, permission denied, validation error, conflict,
  dependency/source unavailable, retrying, saved, dirty, offline, reconnect,
  canceled, duplicate/replayed request, and destructive confirmation;
- light, dark and system appearance; English and Bangla/long labels;
- keyboard-only focus order, Escape/Tab restoration, screen-reader names,
  pointer and touch movement, reduced motion, print/PDF where applicable;
- 1920×1080, 1440×900, 1024×768 and 390×844 without document or main-content
  horizontal overflow.

## Implementation order

1. Trial native Radix Themes controls with default geometry; inventory every
   affected builder consumer and remove redundant local
   control styling across the builder surfaces.
2. Refine the shared builder canvas, header, field/group cards and inspector;
   verify Forms, Profile and Post consumers together.
3. Refine settings, Entries, preview/respondent and list compositions using the
   same tokens and action hierarchy.
4. Add only the smallest missing loading/error/recovery affordance required by
   the state matrix; keep existing API and persistence paths unchanged.
5. Capture before/after evidence at all viewports/themes, then rerun affected
   UI tests, types, lint, build, contracts and browser/resource gates.

## Acceptance

- Modern professional visual quality is mandatory. Review rendered populated
  screens and dialogs for hierarchy, compact density, alignment, typography and
  consistent geometry. A visually unfinished result fails even if tests pass.
- Each visible control validates, persists, reloads and produces its stated
  effect; no mock-only success states.
- Shared Core changes pass Forms, Profile and Post field tests and rendered
  checks together.
- The sole added interaction dependency is pinned Radix Tabs; installed
  Dialog/Popover/Slot, CVA and Tailwind remain the foundation. No new route,
  Form data schema, storage ledger, CSS authority or competing listener/build is introduced.
- Browser evidence records changed tabs/dialogs, keyboard/touch, overflow,
  console/request failures, save/reload and cleanup; auth and fixtures are
  removed after the run.
- Goal status and `pending_log.md` are revised after each observation. The goal
  remains open until implementation, affected regressions and final browser /
  resource acceptance all pass.

## Exclusions

Payments, registration/OTP, CRM, advanced moderation, independent Marketplace
execution, tenant migration work and unrelated Page/Theme redesign remain with
their owning plans.

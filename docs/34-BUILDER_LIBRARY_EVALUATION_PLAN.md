# Complete builder delivery and library decision

Complete the shared Page/Form authoring and typed Theme journeys through durable
save/reload/publication. [Page](17-BLOCK_EDITOR_PROJECT.md),
[Forms](29-FORM_BUILDER_PLAN.md) and Site settings remain owning contracts.
Library selection does not accept product delivery; combined acceptance remains
open under [pending](../pending_log.md).

## Consolidated delivery goal

| Required outcome | Scope/exit |
| --- | --- |
| Dashem/EmDash and ready-builder assessment | Compare exact artifacts/licenses, maintenance, capabilities, accessibility, bundle/resources and matched complete Codex authoring waits. Rejected libraries receive no credit for shared pattern gains. |
| Gutenberg Page UI/UX parity | Complete [doc17's parity matrix](17-BLOCK_EDITOR_PROJECT.md#gutenberg-ui-and-ux-parity): workspace, Blocks/Patterns/Media inserter/search/categories/slash, contextual toolbar/direct text, nested List/outline/breadcrumbs, multi-select/group/transforms, pointer/touch/keyboard moves, scoped commands/shortcuts/clipboard, inspectors/preferences and independent patterns/Form embeds. |
| Durable content journey | Create/save/update/publish, active-Theme draft/public parity, autosave/revision recovery and unsaved navigation protection; retain unknown Plugin content and stable identities. No silent publication after stale/offline/partial/uncertain writes. |
| Shared Forms | Complete selected Forms/Profile/Post Fields authoring improvements, inherited/owned fields, settings/conditions/repeats, templates/private files/respondent contracts. Every visible control persists and works through doc29. |
| Typed Themes/templates | Header/footer/navigation/rails/widgets, compiled parts and responsive settings through existing revisioned Site settings; immutable release assets and trusted React slots. Reuse the declarative compiler; no Astro/template-driver runtime. |
| Complete acceptance | Translations, accessibility, normal/recovery/security/resources, final regression and four-width/two-Theme rendered effects; inspect tabs/dialogs/new windows, cleanup and publish coherent verified milestone. |

Retain Core `BlockTree`/`FieldSchemaDefinition`, compiled catalogs, server
validation and forced-RLS transactions. Library state may be transient only.
No second schema/history authority, hidden local drafts, listener, queue or
remote editor service. Preserve keys, authored translations, revisions, nesting
and unknown content; partial catalogs cannot authorize destructive saves.

## Outcome and recommendation

Retain the canonical shared Page and Form builders. Puck's pinned proof failed
the adoption gate; Form.io's mapping cost does not justify replacing Core fields.
The user confirmed retaining shared Forms. Improve existing commands, schema
controls and patterns. A future replacement needs lossless all-consumer behavior,
free reproducible required tooling, accessibility and lower demonstrated complete
work without a large fork or parallel contracts.

Core UI owns shared controls; Web owns routes/save/preview; Forms owns resources
and respondents; Themes own template source; root reconciles catalogs/acceptance.
CMS migration, paid required services, arbitrary CSS/template-source editing and
external-provider implementation are outside this authoring slice.

## Dashem / EmDash concepts

[Dashem](https://dashem.io/) is the hosting reference;
[EmDash](https://github.com/emdash-cms/emdash) supplies CMS/editor concepts. Use
current upstream evidence when revisiting capabilities; historical beta articles
are not current acceptance.

| Reference | Apply within existing contracts |
| --- | --- |
| [Page layouts](https://docs.emdashcms.com/guides/page-layouts/) | Separate Theme template choice from ordered Page blocks. |
| [Blocks](https://docs.emdashcms.com/guides/blocks/) | Stable keys, compiled catalog, canonical tree and identity/order/nesting checks; schema evolution belongs to the block authority. |
| [Sections](https://docs.emdashcms.com/guides/sections/) | Independent hero/features/CTA/FAQ/Form starter copies; explicit shared-edit for Theme parts and synchronized patterns. |
| [Preview](https://docs.emdashcms.com/guides/preview/) | Authorized active-Theme draft/public parity; reviewer-sharing links need a separate expiry/API slice. |

Form embeds reference the canonical Forms resource/renderer; they never copy the
schema into Page content or submit from editor preview. Business sections stay
Plugin-owned.

## Library comparison

Pinned source evidence below was inspected on 2026-10-14. Moving docs/main/latest
are discovery references; reassess releases before any future adoption.

| Candidate | Decision/evidence to retain |
| --- | --- |
| [Puck 0.23.0](https://registry.npmjs.org/@puckeditor/core/0.23.0) | MIT, React 18/19; [`page-builder-evaluation.mjs`](../core/ui/scripts/page-builder-evaluation.mjs) pins SHA-512/provenance. Mapping/artifact checks passed, but rendered keyboard reparenting retained the old parent; transient tree/history and adapter cost had no demonstrated complete-work gain. Removed from dependencies. This rejects this proof, not all upstream capability. |
| [Craft.js](https://github.com/prevwong/craft.js) | MIT React engine; custom resolver/serialization require host toolbar/inspector/preview/a11y. Unverified fallback; retain current editor unless full adoption gates pass. |
| [GrapesJS](https://github.com/GrapesJS/grapesjs) | BSD-3-Clause HTML/CSS/project-JSON editor; React wrapper does not render React canvas components. Typed Theme/block mismatch; separate Studio renderer/license is not a required-tool choice. |
| [Form.io 5.7.0](https://registry.npmjs.org/@formio/js/5.7.0) | MIT browser builder/renderer; [`form-builder-evaluation.mjs`](../core/ui/scripts/form-builder-evaluation.mjs) pins SHA-512 and inventories `fieldSettingPaths`. Seven of 20 setting paths have identifiable native controls; 13 need canonical mapping/custom UI. Pages/repeats/conditions/providers/private IDs/translations/inheritance add host work. No runtime or React wrapper adopted. Free accessibility unmeasured; separately licensed module cannot be required. |
| [SurveyJS](https://surveyjs.io/faq/licensing) | MIT renderer, commercial visual Creator; excluded as required tooling under current policy. Revisit redistribution terms only if policy changes. |
| [JSON Forms](https://jsonforms.io/community/) / [rjsf](https://github.com/rjsf-team/react-jsonschema-form) | MIT/Apache-2.0 renderers, not the requested ready visual builders. Schema translation still leaves authoring work; rjsf data-URL files do not replace opaque private attachment IDs. |
| [dnd kit](https://github.com/clauderic/dnd-kit) | Optional MIT toolkit only for a measured interaction gap. Pin one API generation and prove keyboard/touch/nested moves through Core commands; no new drag authority. |

The native Form.io paths are label/description/placeholder/label visibility/
required/mask/visibility; host restrictions still apply. Source mapping is
feasibility evidence, not proof upstream cannot represent other values. No
arbitrary script/expression/provider-upload authoring may bypass Core capabilities.

Exact artifact/license evidence and failed attempts remain reproducible through
the scripts and ignored `output/builder-evaluation/`/`output/playwright/` reports.
Historical compressed chunk sizes are unmatched costs, not final navigation or
marginal library weight. The scoped matched Hero pattern/manual comparison
supports Core pattern reuse only: shared warm setup, excludes source swaps/setup,
and stopped before combined acceptance. It proves no library/Codex coding gain.

## Ordered execution and owners

All seven phases remain part of the authorized delivery; selection phases retain
their decision without replaying rejected runtime implementations.

| Phase | Owner/dependency; required exit |
| --- | --- |
| 1. Baseline/provenance | Root + Core/Web/Theme; inventory blocks, slots and all shared field settings. Pin licenses/artifacts and current baseline; matched Codex waits and bundle/resources disclose cold/warm/cache reuse. |
| 2. Page proof | Core UI/Web/Theme; preserve exact canonical identity/content/order with heading/text/image/nested columns/Form embed, unknown content and public parity. Puck proof rejected; further candidates require complete recovery/rendering before tests. |
| 3. Forms proof | Core field/UI; map every canonical setting before adapters. Reject excessive custom mapping early; otherwise prove pages/repeats/all-any/dynamic options/private files/translations/all hosts without script execution/provider uploads. Existing decision retains Core builder. |
| 4. Selection | Root; compare retained capabilities, adapter code, maintenance, a11y, weight and complete waits. Lossless/no required proprietary service/lower complete work are mandatory. Current selection is canonical builders. |
| 5. Page delivery | Core UI/Web/Theme; complete Gutenberg matrix, independent/synchronized patterns, nested edits/responsive preview/undo/inspectors, durable save/publication and Plugin disable/restore. Cleanly remove replaced interactions; no compatibility layer. |
| 6. Forms delivery | Core field/UI + Forms/Profile/Post; improve existing shared canvas across all consumers. Doc29 owns settings/templates/confirmations/outbox/Entries/files/replay/provider behavior; do not duplicate them. |
| 7. Theme authoring | Theme/Core settings/Web; header/footer/navigation/rails/widgets/compiled parts and typed responsive settings. Release-pinned choices save atomically with Site revision; Page saves cannot substitute for Theme settings. |

## Acceptance and recovery matrix

Use the complete [roadmap state matrix](09-ROADMAP.md#complete-feature-acceptance-workflow)
and [engineering/UI rules](28-ENGINEERING_RULES.md#ui-and-design), finishing the
whole implementation/recovery audit before tests. Builder-specific invariants:

- Stable identities/nesting/unknown content through moves/undo/save/publication;
  missing/partial catalogs never authorize destructive saves.
- Stale/offline/partial/uncertain writes retain drafts and use explicit owning
  read/retry recovery, without silent publication/reconnect writes.
- Preview does not submit/deliver; editor failure leaves public output intact.
  Dispose owned observers/controllers/URLs; no reboot guarantee for unsaved memory.
- Page editing adds no queue. Forms keeps transactional outbox rollback and private
  storage/receipt recovery. Libraries cannot bypass RLS, revision or host limits.
- All four viewports/both Themes include keyboard/native touch, long catalogs,
  focus/Escape rollback, dialogs/tabs/new windows, Plugin disable/restore and
  durable public effects, not only route availability.

## Evidence and open gates

Source contains canonical pattern reuse, private authoring notes, copied/synchronized
patterns/style, safe rich text, server-evaluated conditions and Query/Post card/
Form Input resources. Preview uses authorized projections without private condition
values. Cross-Site patterns use narrow published reads; mutations remain Site-local.
Stable renderer identities preserve nested editor focus. Post Fields owner/revision
fences and dirty-save recovery must remain intact.

Theme choices include release HTML assets, header/footer/navigation alternatives,
widgets/rails and four typed responsive values at three breakpoints, stored by
migration00102 under forced RLS and Site settings revision. Preview is bounded,
same-origin/transient and excludes respondent effects. Exact BIGINT/decimal
handling and stable condition identities prevent rounding/lost drafts; invalid
in-progress numeric input blocks save/autosave.

Keep migration112 immutable; forward migration113 owns its policy correction.
The public-posts p95 threshold stays **750ms at 100 requests/concurrency8**.
Distinguish cold/warm navigation, RSS/heap, lazy chunks and total transfer;
short samples do not establish long-run maxima.

Remaining combined gates are recorded in pending; completion requires:

1. Reconcile shared host recovery and final focused/root/full workspace, types,
   lint/build/contracts/database/RLS/security checks. Catalog, foreign/partial
   receipts, stale/uncertain saves, cancellation and Theme failure remain covered.
2. Freeze final sources; render Page/Form/Profile/Post/Theme at 1920×1080,
   1440×900, 1024×768 and 390×844 with both Themes. Include notes recovery at every
   width, picker lifecycle, expanded dialogs/tabs/new windows, translations,
   native touch/keyboard and durable save/reload/public effects. Historical view
   counts or fallback-assisted moves do not prove this matrix.
3. Prove real UI template save/reuse with independent identities; actual private
   upload, submission/Entries/download, anonymous denial and redaction at every
   required width. Public Theme assets do not establish private-file behavior.
4. Meet unchanged latency/query/resource gates, inspect rendered results, remove
   owned fixtures/auth and restore the single dev listener plus ready/info/login
   probes. Evidence stays ignored under `output/playwright/`; no competing build.
5. Record scoped revision/commands/waits/cache reuse and explicit skips; compact
   PROJECT_LOG, remove completed pending entry and commit/push only verified work.

An accepted source slice or older browser pass cannot close the complete goal.

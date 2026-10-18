# Complete builder delivery goal and library evaluation

Goal revised 2026-10-14. Status: implementation authorized; expanded Gutenberg
delivery and final acceptance remain open. “Dashem” is interpreted as dashem.io and the second
builder as the form builder. This evaluation supports the owning
[block/editor contract](17-BLOCK_EDITOR_PROJECT.md) and
[Forms plan](29-FORM_BUILDER_PLAN.md); it creates no replacement authority.

## Consolidated delivery goal

**Active objective:** assess Dashem/EmDash concepts and ready Page/Form libraries;
complete the selected shared Form improvements; deliver end-to-end WordPress
Gutenberg Page UI/UX parity and typed Theme authoring; use the existing template
compiler for draft/public rendering; verify durable save, reload and publication
through final regression and rendered acceptance. All preceding user tasks are
included. Selection, implementation and acceptance are separate gates; the goal
stays active until every required outcome below passes.

The active goal's tool label remains **Implement all** because its interface
cannot edit an unfinished objective. This section records the requested revised
scope; it does not reset progress or declare unfinished work complete.

| Requested task | Owning work and acceptance |
| --- | --- |
| Check Dashem concepts and ready builders | Finish the concept assessment and exact Page/Form candidate comparisons below. |
| Decide library versus raw code, especially Forms | Record the evidence for retaining shared Core builders; adoption requires lossless integration and lower demonstrated work. |
| Template driver / Astro-style rendering | Reuse the existing declarative compiler and trusted Theme slots; verify selected templates in draft, homepage/privacy and published Page output. |
| Proceed with Form suggestions | Complete the shared Forms/Profile/Post Fields improvements and canonical Form embeds under doc29. |
| End-to-end Gutenberg Page UI/UX parity | Complete every workflow in doc17's parity matrix, including durable publication, Plugin recovery and Theme switching. |
| Typed Theme authoring | Complete header/footer/navigation/rails/widgets and responsive settings; compiled and installed Themes must use the same validated release assets. |
| Deliver and verify all tasks | Close the recovery, translation, accessibility, performance, browser and regression gates below, then publish a coherent verified milestone. |

Complete all seven execution phases below and the full
[Gutenberg UI/UX parity matrix](17-BLOCK_EDITOR_PROJECT.md#gutenberg-ui-and-ux-parity).
Completion includes these outcomes together:

1. Finish the Dashem/EmDash concept assessment and reproducible Page/Form library
   comparisons, with exact licenses/artifacts, maintenance, capability mapping,
   accessibility, bundle/resource cost and matched Codex authoring evidence.
   Retain the existing builders where a replacement fails the adoption gates;
   do not attribute shared pattern improvements to a rejected library.
2. Deliver Page authoring with Gutenberg-equivalent working workspace, inserter
   search/categories/Blocks/Patterns/Media, slash insertion, contextual toolbar,
   direct editing, nested List view/outline/breadcrumbs, multi-selection,
   grouping/transforms, pointer/touch/keyboard moves, scoped command search,
   shortcuts/clipboard, Page/Block inspectors and usable editor preferences.
   Include independent starter patterns and canonical Form embeds.
3. Complete draft creation, save/update/publish, preview/public Theme parity,
   existing durable autosave/revision recovery and unsaved navigation protection.
   Preserve canonical identities, unknown content and Plugin disable/restore;
   resolve stale, offline, partial and uncertain writes without silent publication.
4. Deliver the selected shared Form authoring improvements across Forms, Profile
   and Post Fields, preserving inherited/owned definitions, settings, conditional
   and repeated fields, templates, private attachments and respondent contracts.
   Every visible authoring control must save, reload and produce its effect.
5. Deliver typed Theme authoring for header/footer/navigation/rails/widgets,
   compiled template parts and responsive settings through the existing Site
   settings authority. Reuse the declarative compiler and trusted React slots;
   no additional Astro or template-driver runtime is required.
6. Complete translations, accessibility and the full normal/failure/recovery
   audit, retaining authorization, tenancy, forced RLS, bounded commands and
   cleanup. Finish implementation before test commands. Close performance and
   resource gates, including the unchanged public-posts latency threshold.
7. Verify the final source with focused checks, full root/workspace regression,
   types/lint/build/contracts/OpenAPI, applicable migration/database/query-plan
   and security/resource gates. Inspect actual save/reload/publish and all relevant
   menus/dialogs/previews/new tabs at the four required viewports with keyboard
   and touch. Record scoped evidence, clean up owned fixtures/auth, then commit
   and push the verified coherent changes without protected unrelated work.

This goal remains active until every outcome and its owning acceptance gates
pass. Earlier passes do not establish acceptance of later changes. The existing
exclusions and authority boundaries below remain in force.

The combined source implements private authoring notes, style copy/paste, durable
copied/synchronized patterns, safe rich-text formatting, semantic presentation,
server-evaluated conditions and Query/Post card/Form Input resources. Draft
preview uses the owning API projection and never exposes private condition
values. Pattern reads across Sites use a narrow published projection; table
mutation remains Site-local. Renderer identities remain stable during draft
edits so nested Plugin editors retain focus and their in-progress text.
No visible control may be accepted without its validated, durable advertised
effect. Preserve unknown Plugin content, tenant authorization and safe recovery.

The source also fences Post Fields by owner and revision, preserves dirty edits
through refetch/failure, rejects duplicate saves and uncertain/foreign receipts,
and ships Theme alternatives in validated release HTML assets. Shared numeric
inputs, authoring conditions, runtime comparison and migration 111 preserve exact
BIGINT/decimal values. Invalid in-progress numeric input blocks save/autosave;
stable rule identities preserve edits during unrelated inspector changes.
The final source also bounds the Customiser desktop rail and makes both Theme
Page wrappers shrink and wrap long authored titles. Shared resource cancellation
and its owning test are reconciled builder preview prerequisites.

Current completion gates, in execution order:

1. Tree 10ef22349fb0e2a03892ba3efbce400ab18e6b8e passed focused checks,
   types/lint, root/full-workspace regression and build. Web's 628/628 is one
   package within the workspace. A new shared drag-status fix needs fresh gates.
2. Complete native touch and four-viewport/two-Theme Page/Form/Profile/Post Fields
   and Theme acceptance, including settings/Entries, templates, realtime assets,
   preview click-to-edit, dialogs/new tabs, keyboard/recovery and durable effects.
   Independent review proved pointer-status layout shift and invalid CDP touchEnd
   input caused the repeated Profile move failure. The source/helper now fix those
   causes; fallback-assisted runs do not establish native touch acceptance.
3. Configured disposable notification queue/delivery passed 1/1 without skips.
   Current browser runner cleanup/restoration remains serialized under root;
   inspect its terminal ownership receipt and all three canonical probes. Earlier
   startup, filesystem, child-timeout and native-touch failures remain retained.
4. Inspect final images, console/requests, exact owned/auth cleanup, current
   latency/query-plan, resource/security and contract/OpenAPI evidence. Vite warm
   resource timings alone do not establish cold-load or process-resource gates.
   Commit/push only the verified coherent milestone; keep the full goal active.

## Outcome and recommendation

Retain the canonical shared Page and Form builders. The pinned Puck proof failed
the adoption gate; Form.io's mapping cost does not justify replacing the shared
field authority. Reuse Core commands, schema controls and patterns to improve
authoring. A future replacement must demonstrate lossless contracts,
accessibility and lower complete authoring work across every consumer.

The user subsequently authorized all seven execution phases. Core UI owns
library adapters and shared controls; Web owns routes and save/preview transport;
Forms retains its resource and respondent contracts; Theme assets own template
source. Root owns reconciliation, translations and acceptance. CMS migration,
paid services, arbitrary CSS/template source editing and external providers are
excluded. The existing Page, Form and Site settings operations own publication.
The user confirmed retaining the shared Form builder. No additional Form or
template driver is required: `SchemaForm` owns interactive fields, and Core's
existing declarative template compiler owns layouts/parts with trusted React
slots. Astro's HTML/server rendering and hydration model would add another build
path here; adopting that framework is outside this authoring slice.

## Dashem / EmDash concepts

[Dashem](https://dashem.io/) describes managed EmDash hosting. The CMS and editor
concepts come from [EmDash](https://github.com/emdash-cms/emdash), an Astro CMS
with structured content, templates, Plugins and agent tooling. Its April beta
articles are historical; use current upstream documentation for capabilities.
Apply useful authoring ideas within Platform's existing Node/React contracts.

| Reference concept | Proposed Platform application |
| --- | --- |
| [Page layouts](https://docs.emdashcms.com/guides/page-layouts/) distinguish choosing one layout from composing many blocks | Keep Theme template selection separate from the Page's ordered block content. |
| [Blocks](https://docs.emdashcms.com/guides/blocks/) have stable keys, retained schema versions and declared fields | Use the compiled catalog and canonical `BlockTree`; prove identity/order/nesting preservation. Audit future schema evolution in the owning block contract before adding version fields. |
| [Sections](https://docs.emdashcms.com/guides/sections/) copy reusable content into an entry; centrally queried sections can stay synchronized | Offer starter patterns with independent copies. Keep shared header/footer parts under the Theme contract, with an explicit shared-edit action. |
| [Preview](https://docs.emdashcms.com/guides/preview/) renders unpublished content through authorized, expiring access | Use the active Theme for draft/public parity. Authentication and expiry stay with Platform; reviewer-sharing links would be a separate API slice. |

Candidate patterns: hero, feature grid, CTA, FAQ and form embed, composed from
existing registered blocks where possible. Business-specific sections remain
Plugin-owned. A form embed references the Forms resource and uses its canonical
renderer; it does not copy a form definition into a Page or submit in editor preview.

## Existing implementation to preserve

Source inspection confirms React 19 in `web/package.json`, with an existing
`BlockEditorPanel.tsx`, bounded undo/redo, schema inspector, revision-aware save
and Theme preview. `core/ui/src/block-editor-model.ts` supplies tree commands;
OpenAPI owns block catalog/read/replace operations and the 500-block limit.
Puck would replace editing interactions, not the API or public content format.

`core/ui/src/field-schema-builder.tsx` and `core/field/src/builder-model.ts`
already supply shared field authoring to Forms, Profile and Post Fields.
`FormEditorWorkspace.tsx` adapts it to Forms; `EmbeddedForm.tsx` owns respondent
composition. Forms already has conditional/repeated fields, templates, versioned
publication, response/draft recovery and private attachments. Evaluate complete
consumer parity before replacing any shared authoring surface; doc29 owns gaps.

## Page library shortlist

| Library | Verified offering | Decision and remaining proof |
| --- | --- | --- |
| [Puck](https://puckeditor.com/docs) | MIT visual React editor, own React components, nested slots and JSON data; [manifest](https://github.com/puckeditor/puck/blob/main/packages/core/package.json) declares React 18/19. [Server rendering](https://puckeditor.com/docs/integrating-puck/server-components) is available. | First proof of fit. Reuse Theme renderers and schema controls. Its [data model](https://puckeditor.com/docs/api-reference/data-model/data) must map to Platform's tree without losing fields or disabled Plugin blocks. Keyboard, touch and styling remain gates; [accessibility work](https://github.com/puckeditor/puck/issues/269) is not a compliance certificate. |
| [Craft.js](https://github.com/prevwong/craft.js) | MIT React editor engine, custom component resolver and [node serialization](https://craft.js.org/docs/guides/save-load-state); [manifest](https://github.com/prevwong/craft.js/blob/main/packages/core/package.json) declares React 19. | Fallback if Puck cannot express the contract. Toolbar, inspector, preview composition and accessible interaction still need substantial host UI. SSR integration remains unverified. Compare against retaining the existing editor. |
| [GrapesJS](https://github.com/GrapesJS/grapesjs) | BSD-3-Clause browser builder with project JSON. Its MIT [React wrapper](https://github.com/GrapesJS/react) supports React 19 but explicitly does not render React components in the canvas. | Poor default fit: HTML/CSS authoring conflicts with typed block/Theme output. The [Studio React renderer](https://app.grapesjs.com/docs-sdk/plugins/custom-renderer/react) has a separate [license](https://github.com/GrapesJS/studio/blob/main/LICENSE.md). Do not make it the required editor. |

Puck's [composition](https://puckeditor.com/docs/extending-puck/composition),
[theming](https://puckeditor.com/docs/extending-puck/theming) and dictionary must
preserve shared semantic controls, Site design tokens and Language catalogs.
Use local fonts and its no-external stylesheet where applicable. Paid Puck Cloud
is unnecessary. Rich-text editors are field controls, not substitutes for a
Page layout builder; reuse the installed MDX editor unless a specific gap proves
another dependency necessary. Maintenance review should use the exact selected
release, not a repository's moving main branch.

## Form library shortlist

| Library | License / actual builder | Decision and remaining proof |
| --- | --- | --- |
| [Form.io](https://github.com/formio/formio.js) with [React wrapper](https://github.com/formio/react) | MIT browser builder and renderer; wrapper declares React >=17 and documents React 18/19. Supports conditions, repeated grids and file controls. | First free ready-builder candidate. Restrict component options to Core capabilities; prove mapping, design tokens, translations and every shared consumer. Its [accessibility module](https://form.io/features/form-accessibility/) is separately licensed; OSS keyboard/assistive use must pass without requiring it. Browser code does not require replacing Platform with Form.io's backend. |
| [SurveyJS](https://surveyjs.io/faq/licensing) | Form Library is MIT; visual Creator requires commercial developer licenses. React 19 is declared by current published React packages. | Ready commercial alternative if licensing policy changes. Separate Creator from the free renderer. Review redistribution/platform-use terms before adoption; no paid dependency assumed by this plan. |
| [JSON Forms](https://jsonforms.io/community/) | MIT schema renderer; its official visual editor is an unmaintained proof of concept. | Does not supply the requested ready builder; adds schema/UI-schema translation while authoring remains ours. |
| [rjsf](https://github.com/rjsf-team/react-jsonschema-form) | Apache-2.0 JSON Schema renderer with custom widgets, not a ready visual builder. | Does not replace authoring. Its default [file widget](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/widgets/) uses data URLs; private attachments need the existing opaque-ID control. |

Fallback: keep `FieldSchemaBuilder` and evaluate MIT
[dnd kit](https://github.com/clauderic/dnd-kit) only for a measured interaction
gap. Current [React docs](https://dndkit.com/react/quickstart/) use
`@dnd-kit/react`; legacy `@dnd-kit/core`/`sortable` is a different API generation.
Pin one generation after checking its keyboard/touch and nested move behavior.
It is a drag toolkit, not a full form builder, and it must invoke Core commands.

## Pinned candidate evidence

Inspected 2026-10-14 against the published npm artifacts; repository `main`,
current documentation and `latest` tags are discovery references, not pinned
capability evidence. Both registry `latest` tags matched these pins on that date.
Recent publication establishes maintenance activity, not future support or
Platform accessibility compliance.

| Candidate | Exact artifact and license | Reproducible local evidence |
| --- | --- | --- |
| Puck 0.23.0, published 2026-08-07 | [npm version metadata](https://registry.npmjs.org/@puckeditor/core/0.23.0), [492,501-byte archive](https://registry.npmjs.org/@puckeditor/core/-/core-0.23.0.tgz); manifest MIT and [license at published gitHead](https://github.com/puckeditor/puck/blob/b4204f09fde3f4b286294567fce53fafa7136858/LICENSE). The archive contains no separate license member. React peer is 18/19; 36 direct dependencies. [Pinned release notes](https://github.com/puckeditor/puck/releases/tag/v0.23.0) describe its dictionary and outline work. | [`page-builder-evaluation.mjs`](../core/ui/scripts/page-builder-evaluation.mjs) pins/verifies SHA-512 and checks removal from Core UI dependencies. Historical `output/builder-evaluation/puck.json` is the candidate inventory, not the current canvas. |
| Form.io 5.7.0, published 2026-10-09 | [npm version metadata](https://registry.npmjs.org/@formio/js/5.7.0), [4,904,132-byte archive](https://registry.npmjs.org/@formio/js/-/js-5.7.0.tgz); its `package/LICENSE.txt` and manifest are MIT, with 35 direct dependencies. | [`form-builder-evaluation.mjs`](../core/ui/scripts/form-builder-evaluation.mjs) pins/verifies SHA-512 and inspects source without executing it. `output/builder-evaluation/formio/report.json` retains archive-member/line references and every canonical setting path. No React wrapper artifact was installed or evaluated. |

The Form.io inventory consumes [`fieldSettingPaths`](../core/field/src/types.ts):
20 conditional setting paths, 16 field types and 17 render types. Seven paths have
identifiable native controls: label, description, placeholder, label visibility,
required, mask and visibility. These still require host restrictions. The other
13 require canonical mapping/custom controls; this is a source feasibility
classification, not proof that upstream cannot represent their values. Pages,
nested repeats, all/any conditions and 14 operators, approved data sources,
private attachment IDs, translations and inherited Forms/Profile/Post Fields
remain host integration costs. Script/provider authoring must be constrained.
The vendor's [accessibility module](https://form.io/features/form-accessibility/)
is separately licensed; free runtime accessibility remains unmeasured.

The retained Puck build snapshot
`output/builder-verification/build-d6b04cb0-9db2-499a-a6d9-e9ccad1d89e3` contains
`web/dist/client/assets/page-builder-_xpPqBdM.js` (465,062 bytes) and
`page-builder-CWTwUG0k.css` (92,545 bytes). Its `build-final.log` reports 124.08kB
and 14.09kB gzip respectively. These historical lazy chunk costs include the host
adapter; they are not marginal library size, total navigation transfer or the
final canonical build. Form.io's published full bundle is 1,675,189 bytes,
445,645 gzip in the source report; it was never shipped by Platform. Compression
settings and transitive/shared chunks prevent treating these as matched totals.

Retained Page attempts `builder-ab8c52b94a7f45839f200d43cd2d90da` and
`builder-7dc5b771680948cc979058e2bb61ffcd` under `output/playwright/` both record
pointer/touch reparenting followed by the keyboard placement retaining its prior
parent. Cleanup passes; command waits were 302.2s and 82.8s. These failed attempts
support rejection, not an upstream-wide defect or authoring-speed claim. The
candidate also needed a transient nested tree and separate history beside Core.
Neither candidate remains in the owning package manifest or current lockfile.

The successful 1920px Hero pair in retained run
`builder-029ee354ca174d7280cfdf568cf3b98f` compares the same four nodes/order with
save/reload/publication. Manual authoring used 28 actions/2140ms and pattern
authoring 4 actions/321ms; command waits were 1683/270ms and navigation 3.460/3.567s.
Authentication, dependencies and the dev runtime were shared and warm; these are
ready-editor authoring measurements, excluding setup/source swaps. They establish
shared pattern reuse, not Puck benefit or Codex coding-speed savings. That run
later stopped at the Customiser layout defect, so this scoped pair does not
close combined browser acceptance. Final bundle/navigation/resource samples
and their limits are recorded below.

## Ordered execution and owners

| Phase | Proposed owner, work and completion gate |
| --- | --- |
| 1. Baseline and provenance | Root reconciles active claims. Core/Web owners inventory supported blocks, Theme slots and Forms/Profile/Post field options. Record exact package artifacts, licenses and current editor baseline. Measure matched Codex authoring command waits and runtime bundle/resource use, disclosing cold/warm reuse. |
| 2. Page proof of fit | Core UI owns the Puck adapter; Web owns the editor route/save adapter; Theme owner owns preview/public parity. Use heading, text, image, nested columns and a Forms embed. Round-trip through the existing API and compare canonical identity/content/order. Preserve unsupported stored nodes; no durable Puck JSON. Complete recovery and rendering before tests. |
| 3. Forms proof of fit | Core field/UI compares a pinned Form.io artifact against the complete canonical settings inventory before creating runtime adapters. A candidate requiring extensive custom mappings can be rejected at this gate. Otherwise prove pages, nested repeats, all/any conditions, dynamic options, translations, private files and every shared consumer without script/expression execution or provider uploads. |
| 4. Selection | Root compares adapter/UI code, retained capabilities, maintenance, accessibility, package weight and matched complete authoring waits. Accept only with lossless mapping, no required proprietary service and lower demonstrated work. Reject a mapping that needs a large fork or a second schema authority; record retaining the existing builder as a valid result. |
| 5. Page delivery | Cut over the bounded Page authoring surface to the accepted option; deliver patterns, nested editing, responsive preview, undo/redo, inspector, save/reload and publication. Cover compiled Plugin contributions and Theme changes. Delete replaced interactions only after acceptance; no unapproved compatibility layer. |
| 6. Forms delivery | If the replacement passes, cut over all shared consumers together. Otherwise improve the existing shared canvas using the measured interaction findings. Existing confirmations, notifications, Entries, templates, attachment/replay and provider contracts remain owners. |
| 7. Theme authoring | Included in the authorized implementation under doc17: header/footer/rails/template parts and typed responsive settings. Compiled immutable template source stays Theme-owned; validated release-pinned choices publish through the Site settings revision/transaction. Page block saving cannot substitute for Theme settings saving. |

Library state is transient editor state; persisted content is `BlockTree` or
`FieldSchemaDefinition`. Derive component options from compiled registries and
capabilities. Preserve client IDs, field keys, revisions, unknown stored content,
localized authored values and parent/order relationships. Reuse server validation
and forced-RLS transactions. No second autosave store, queue, listener or remote
library service. Catalog unavailability must block destructive saves.

## Acceptance and recovery matrix

Finish the complete selected slice and audit these paths before focused tests,
then root/full workspace regression and applicable types/lint/build/contracts,
OpenAPI/migration, database/RLS/query-plan, security/resource and browser gates.

| Path | Required observable behavior |
| --- | --- |
| Normal / empty / maximum / reload | Insert/edit/move/duplicate/remove nested nodes; undo/redo; validate/save/reload/preview/publish with stable IDs. Prove declared node/depth/byte limits and responsive layout. |
| Offline / reconnect / retry / partial reply | Preserve unsaved state, show explicit recovery and never silently publish on reconnect. Re-read the authoritative revision after uncertain saves; use each existing operation's replay rules. Forms submissions keep their accepted receipts and immutable commands. |
| Stale / concurrent / duplicate | Reject stale revision without overwriting; expose reload/compare/discard. Double actions do not create duplicate durable writes, responses or notifications. Reordering retains stable field/block identities. |
| Missing / retired / disabled / partial catalog | Preserve stored nodes and unavailable content; prevent new unsupported insertion. Catalog/renderer failures cannot prune a tree or turn a partial load into a valid save. Restore capability or explicitly resolve the affected content. |
| Authorization / tenancy / malformed / expiry | Existing server capabilities/RLS control writes and private files. Reject foreign IDs, cycles, excessive nesting/payloads, unsafe URLs and executable content. Expired authentication/commands/attachments use existing recovery, without exposing drafts or secrets. |
| Cancellation / timeout / dependency failure | Abort owned work, retain recoverable draft context, bound lifetimes and expose explicit retry. Remove observers/listeners/temporary URLs on unmount; editor failure leaves public rendering intact. Preview makes no submission/provider writes. |
| Storage-full / reboot | Failed writes leave the last committed definition intact; no success indicator until confirmed. Recover server drafts/receipts/private objects under their existing policies. Unsaved in-memory edits have no reboot guarantee; do not imply one or introduce a hidden local store. |
| Queue-full / provider failure | Page authoring adds no queue, so queue admission is not applicable there. Forms publication/submission must retain existing transactional outbox/admission rollback and retries; a library cannot bypass them. |
| UI / extension lifecycle | Render 1920x1080, 1440x900, 1024x768 and 390x844, including inserter/inspector dialogs, preview and new tabs. Verify keyboard/touch moves, focus/Escape rollback, long labels, translations, overflow, console/requests and save/reload. Preview/public parity and Plugin disable/restore remain required. |

Use `node tools/platform.mjs dev`, committed Playwright configuration and one
reused authenticated context; evidence/auth stays ignored and auth is removed.
No production build beside the dev runtime. Additional migration/query-plan
checks apply only if the selected delivery actually changes those contracts.

## Evidence and open gates

Implemented scope; final combined acceptance remains open:

- Puck 0.23.0 passed artifact/license and lossless mapping checks but failed the
  adoption gate. Retained rendered attempts kept the previous parent after a
  keyboard reparent command, despite store synchronization corrections. The
  candidate adds a transient tree, separate history and substantial adapter code;
  no lower complete authoring work is demonstrated. The pattern improvement is
  Core-owned and works on either canvas, so it cannot justify library adoption.
  Puck is removed; the lazy canonical canvas uses shared commands, Theme
  renderers, schema controls, pointer/touch moves and bounded host history.
  Hero/features/CTA/FAQ/Form patterns create independent copies; Form embeds
  reference canonical Forms resources. This clean cutover remains under acceptance.
- The source/artifact Form.io 5.7.0 comparison finds 7 of 20 canonical settings
  native and 13 requiring custom mapping. Retain shared Core field authoring;
  improve keyboard/touch movement across fields, containers and pages for all
  consumers. No Form.io runtime or paid accessibility service is introduced.
- Theme authoring supplies compiled header/footer/navigation alternatives,
  widget/rail placement and four typed responsive values at three breakpoints.
  Migration00102 stores choices relationally behind forced RLS, pinned to a Theme
  release and saved atomically with the existing settings revision. Live preview
  is bounded, same-origin and transient; respondent effects cannot mount there.

The pre-test recovery audit covers bounded/rejected moves, missing/disabled
catalogs, partial/foreign save replies, offline/reconnect, stale/concurrent saves,
uncertain-result reload/retry, cancellation/timeouts and Theme asset failure.
Site handoff leaves the current document before reusing another tenant's cache.
Settings mutations revalidate current requester, session and policy under locks
and recheck request lifetime before commit. No new queue or local draft store is
added: queue/provider admission remains Forms-owned, failed storage transactions
roll back, and unsaved in-memory changes have no reboot guarantee. Authored checks
include disposable PostgreSQL RLS, expiry, concurrency and rollback cases.

Current evidence, with scope limits:

The shared source includes explicit Form conflict discard consent followed by a
fresh owning read. Failed/offline/stale replies and intervening edits retain the
draft; accepted data updates the existing query cache. Shared transport rejects
foreign Form identities. Owning checks cover concurrent saves, failed reload and
retry; the last full source receipt is scoped below. Current combined source and
rendered acceptance remain open.

| Gate | Verified receipt and remaining work |
| --- | --- |
| Full staged source pass | Tree 10ef22349fb0e2a03892ba3efbce400ab18e6b8e passed focused checks, types, lint, root, full workspace regression and build. Web's 628/628 is one package's count. Later deltas require their own acceptance. |
| Current source batch | Tree c78d48a5cb2316987661500becfa7fc00d273204 verifies 1,655 source hashes and 44 links; focused checks, types (930.601s), lint (116.688s) and root (163.148s) pass. Workspace fails the GC child 12s and first live transport 30s bounds; build was not run. Focused API helper imports pass 29/29 locally, with GC at 5.067s and unchanged limits/assertions. The later 17d89c2 exported-source server gate fails GC at 12.112s (28/29); later stages were not run. Final combined source and native rendered acceptance remain open. |
| Reproducible dependencies | The staged export used an offline frozen install with lifecycle scripts disabled, reusing 629 packages from the warm pinned store in 5m55.5s. It has no canonical `node_modules` junctions. This is an export-install command wait; no fresh download speed is claimed. |
| Database and contracts | Earlier `forms-labels-live-result.json` records one live PostgreSQL Form-label test passing without skips (35.207s); contracts 242/242 and generated OpenAPI drift pass within their receipt scope. Earlier selected-Page/privacy/layout and projection/RLS/Down/Up receipts retain their documented scope. Applied migration 112 is immutable; forward migration 113 owns its policy correction. Each browser run requires its own owned cleanup/restoration receipt; prior recovery does not establish the running fixture's restoration. |
| Security | The earlier production dependency audit reports 0 advisories across 698 dependencies; the staged export retains the pinned frozen dependency contract. |
| Latest rendered diagnostic | Run 9663a1163df1481aba1cd1ae8a872420 stopped before browser launch on worker startup failure. Owned cleanup passed; original dev restoration failed its database-envelope probe timeout. A later doctor check passes that envelope. Canonical dev remains stopped. Earlier partial views and keyboard fallback cannot prove native touch or the complete matrix. |
| Current rendered acceptance | No active browser run. Complete four-width/two-Theme acceptance, final console/request audit, exact owned cleanup and that run's canonical dev restoration remain required after the source correction batch and checks. |
| Form control-to-effect coverage | The full browser matrix now requires real reusable-template save/reload/UI reuse and private picker upload/reload/submission/Entries/download/anonymous denial/redaction receipts at each width. The three helpers pass syntax checks; rendered execution remains open. Configured disposable Theme availability and private-attachment lifecycle pass 2/2 without skips on 17d89c2 in current-private-theme-live.log. Public Theme asset uploads cannot prove private Form uploads. |
| Earlier rendered diagnostic | `compact-help-modal-locator-result.json`, run `bc60de27d6954acc89188a160fc90c53`, reached 26 mobile views confirming whole-word settings tabs and compact field rows, then failed a background Help locator hidden by its modal. The locator was corrected; owned cleanup/restoration passed. This bounded evidence does not establish acceptance of later controls or the complete four-width/two-Theme matrix. |
| Authoring measurement | The successful matched Hero pair above proves shared pattern reuse with action counts, command waits and warm reuse disclosed. It does not prove a library benefit or coding-speed gain. |
| Latency and query plans | Previous idle/repeat public-posts p95 is 622.4/218.3ms, with 100 requests/scenario and concurrency 8, against the unchanged 750ms gate. Startup primes the public-post route across the bounded pool before readiness. `query-plans-current.log` passes 12 full forced-RLS query plans. Earlier fresh-launch cold/warm p95 was 587.4/253.4ms; retain these as separate runs within their source/runtime scope. |
| Navigation and resources | Four dev navigation samples pass their owning checks (19.713s command wait): cold login 7262.7ms/17.63MB, warm login 365.1ms/0.372MB, then public navigation 927.6/653.4ms with cache reuse. These are dev/Vite observations, not production navigation claims. Earlier 12-second RSS sampling observed Web peak 216.4MB and worker 32.2MB; this is not a long-run maximum. |
| Earlier lazy client assets | Page client 62kB (17.05kB gzip), commands 255.81kB (68.23kB gzip), CSS 12.2kB (2.2kB gzip); Customiser 48.58kB (13.47kB gzip). These are individual chunks from the retained earlier build, not current staged asset measurements, marginal library cost or total navigation transfer. |

Retained failures distinguish actual layout/recovery defects from harness
identity, locator and request-receipt failures. Earlier scoped passes and partial
view counts do not accept later source. Finish the reconciled source checks and full rendered
matrix, inspect the result, reconcile
console/requests, confirm owned fixture/auth cleanup and that run's dev restoration
probes, then commit/push the selective verified milestone before this goal closes.
The compact-layout rule in AGENTS.md and the UI guide preserves hierarchy,
wrapping and 44px touch access.

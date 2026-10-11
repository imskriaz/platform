# Builder library evaluation plan

Reviewed 2026-10-12. Status: research and proposed execution plan; no library
installed or accepted. “Dashem” is interpreted as dashem.io and the second
builder as the form builder. This evaluation supports the owning
[block/editor contract](17-BLOCK_EDITOR_PROJECT.md) and
[Forms plan](29-FORM_BUILDER_PLAN.md); it creates no replacement authority.

## Outcome and recommendation

Make Page composition easier with a ready React visual editor, and assess a
ready form authoring library against improving the existing shared builder.
First evaluate **Puck for Pages** and **Form.io for form authoring**. Adopt only
after lossless contract integration, accessibility and reduced authoring work
are demonstrated. Retaining the shared Forms builder is the default until a
replacement proves cheaper across all its consumers.

Planning is the requested slice. Application implementation, dependency
installation, CMS migration, paid services, new storage and production adoption
are outside this slice. Proposed implementation owners below are dependencies,
not claims on currently active work. Review published package versions,
licenses, advisories and transitive dependencies again when implementation starts.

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

## Ordered execution and owners

| Phase | Proposed owner, work and completion gate |
| --- | --- |
| 1. Baseline and provenance | Root reconciles active claims. Core/Web owners inventory supported blocks, Theme slots and Forms/Profile/Post field options. Record exact package artifacts, licenses and current editor baseline. Measure matched Codex authoring command waits and runtime bundle/resource use, disclosing cold/warm reuse. |
| 2. Page proof of fit | Core UI owns the Puck adapter; Web owns the editor route/save adapter; Theme owner owns preview/public parity. Use heading, text, image, nested columns and a Forms embed. Round-trip through the existing API and compare canonical identity/content/order. Preserve unsupported stored nodes; no durable Puck JSON. Complete recovery and rendering before tests. |
| 3. Forms proof of fit | Core field/UI owns a restricted Form.io adapter; Forms owns business settings and transport. Use pages, nested repeats, all/any conditions, dynamic options, translations and private files. Round-trip a representative existing form and prove Profile/Post Fields parity. Never enable library script/expression execution, provider uploads, credential answers or unsupported widgets. |
| 4. Selection | Root compares adapter/UI code, retained capabilities, maintenance, accessibility, package weight and matched complete authoring waits. Accept only with lossless mapping, no required proprietary service and lower demonstrated work. Reject a mapping that needs a large fork or a second schema authority; record retaining the existing builder as a valid result. |
| 5. Page delivery | Cut over the bounded Page authoring surface to the accepted option; deliver patterns, nested editing, responsive preview, undo/redo, inspector, save/reload and publication. Cover compiled Plugin contributions and Theme changes. Delete replaced interactions only after acceptance; no unapproved compatibility layer. |
| 6. Forms delivery | If the replacement passes, cut over all shared consumers together. Otherwise improve the existing shared canvas using the measured interaction findings. Existing confirmations, notifications, Entries, templates, attachment/replay and provider contracts remain owners. |
| 7. Theme authoring | Separate later slice under doc17: header/footer/rails/template parts and typed responsive settings. Confirm validated versioned Theme-asset persistence and publish contracts first; Page block saving cannot substitute for Theme asset saving. |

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

Completed: repository/source inspection and official documentation/license
comparison. No hosted authenticated Dashem walkthrough, installs, runtime
prototypes, accessibility checks or regression suites were performed for this
planning slice. Local documentation links and diff hygiene are the plan's checks;
runtime/database/browser acceptance is not applicable to documentation changes.
All candidate integration, lossless round-trip, security and rendered adoption
gates remain open. Planning completion does not establish builder acceptance.

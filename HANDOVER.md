# Platform handover

## First priority: module isolation

Deliver one owning module end to end, with explicit public contracts and checks
for its dependents. Keep unrelated modules outside each change. Follow
[module delivery](docs/09-ROADMAP.md#priority-1-module-isolation) and the existing
[ownership boundaries](docs/27-CORE_AND_SHARED_PACKAGES.md). Do not introduce a
new framework, package per screen, duplicate schema or listener to separate work.

First dependency: close the shared host's failing exported-source GC gate below.
First business-module pilot: Forms. Map its actual imports and consumer contracts, then add
focused boundary checks where enforcement is missing. Accept its standalone
authoring/responding/Entries/templates/private-file journey before moving the
track through Profile/Post Fields, Page authoring and Theme/Customiser.
Forms, Profile and Post Fields share Core field authoring but retain independent
persistence and policy; Page authoring and Theme settings retain separate saves
and lifecycles. Shared Core changes require all affected consumers' acceptance.
Repository-wide automated dependency isolation is not yet proven.

## Preserve the complete goal

Follow-up source fixes cover inherited Page pattern references (pre-write Site
ownership validation and direct local replacement), Customiser recovery receipt
races, text/boolean membership draft delimiters, Profile/Post Fields stale and
offline reload recovery, and generated catalog coverage. Focused source checks
pass 91/91 after these changes. The host GC child still exceeds its unchanged
12-second spawn bound under current Windows resource pressure; its assertions
remain unchanged and the failure is retained as open evidence.

The active goal remains complete professional Page/Form/Theme builders, Gutenberg
parity, compact accessible layouts, realtime Customiser with settings left and
preview right, click-preview-to-edit, persistence, recovery and full acceptance.
No module or the whole goal is accepted merely because focused checks pass.

| Module | Current implementation and next acceptance |
| --- | --- |
| Shared Core and host | Field authoring has its own package entry, used by Forms/Profile/Post Fields. Host diagnostics/deadlines use focused API entries; public API root exports remain. Verify the combined source gate before accepting these changes. |
| Page builder | Canonical canvas, patterns, nested editing, rich text, inspector, history, metadata/resources/notes and public rendering are implemented. Full rendered matrix remains open. |
| Forms/Profile/Post Fields | Shared compact builder, native/keyboard moves, settings, revisions and recovery are implemented. Corrected native touch release still needs browser proof. New template-reuse and private-upload flows are mandatory at every width and have only passed syntax checks. |
| Theme/Customiser | Typed template parts/layout choices, realtime preview and contextual settings/content handoff are implemented. Accept both Themes at every required viewport, including public output and save/reload. |
| Operations and delivery | Finish source/build, current resource/latency/query/security gates, visual review, owned cleanup and canonical dev restoration; then commit/push only the coherent verified milestone. |

## Source and current execution

- Frozen staged tree: `17d89c2c2cfc8dfd2d86be4f8eea3e48d3af1cd9`.
  Selective composition: 358 paths; 12 unrelated protected paths remain excluded.
  Handover/workflow documentation edits are unstaged and do not change this tree.
- Source coordinator PID `18996`, exec session `52023`, is terminal: the receipt
  is failed and its process is absent. The exported-source server gate passes
  28/29; the GC child's 12s limit fails at 12.112s. Later stages were not run.
  Diagnose this exported-source failure before resuming the pipeline; do not
  treat the earlier canonical-worktree pass as a combined source pass.
- Source receipt: `output/builder-verification/staged-source-result.json`.
  Export/ownership: `staged-export-result.json`, `builder-commit-manifest.json`
  and `staged-builder-result.json` in the same directory. Reuse passing checks
  only under their actual source/input scope.
- Last complete earlier source pass: tree `10ef22349fb0e2a03892ba3efbce400ab18e6b8e`.
  Tree `c78d48a5cb2316987661500becfa7fc00d273204` passed focused checks,
  types, lint and root; workspace failed two Web server timing cases, and build
  was not run. Its failure receipt/log are retained as `staged-source-c78d-workspace-failure*`.
- Root diagnosed a 24.301s full-API module load inside a GC child's 12s budget.
  Focused host imports pass all 29 server tests in the canonical worktree,
  including GC in 5.067s, with unchanged assertions/time limits. The later export
  failure leaves the correction unaccepted; the pre-change diagnostic does not
  prove its remaining cause. No end-to-end authoring-speed gain is established.
- Configured disposable Theme availability and private-attachment lifecycle
  pass 2/2 without skips on tree `17d89c2`; see `current-private-theme-live.log`.
  Earlier metadata/projection each pass 1/1 and notification delivery passes 1/1
  within their recorded source scope. Notification proof uses an in-memory driver.

## Continue acceptance safely

1. Inspect `staged-source-focused-server-host.log` and the actual exported import/
   startup phases for the GC failure. Preserve its current assertions/budgets;
   do not infer a remaining cause from the earlier diagnostic or blindly retry.
   After correction, finish focused and full source gates at the final bytes.
2. After the same-tree full source pass, run
   `node output/builder-verification/metadata-browser-final-runner.mjs`.
   It owns the disposable fixture and canonical stop/restore. Use committed
   Playwright configuration, one authenticated context, 390×844, 1920×1080,
   1440×900 and 1024×768, `twentytwentyfive` and `community`, keyboard/touch,
   dialogs/new tabs and save/reload/public effects.
3. Native touch must commit on actual release with empty CDP touchEnd points;
   no keyboard fallback. New reusable-template/private-upload helpers must emit
   required per-width completion receipts. Inspect rendered images and reconcile
   console/requests; partial view counts do not accept the matrix.
4. Finish current latency/resource/query/contract/security gates. Confirm owned
   DB/storage/auth cleanup and `/ready`, `/api/v1/info`, `/login` all return 200.
   Update the module track and evidence before selective commit/push.

Canonical dev was stopped at handover preparation. Latest browser diagnostic
`9663a1163df1481aba1cd1ae8a872420` failed before browser launch; owned cleanup
passed and automatic restoration failed. Doctor subsequently passes the database
resource envelope. Use `node tools/platform.mjs dev`; keep one listener and do
not run a production bundle beside development. Do not terminate unrelated
Codex Manager/VS Code processes; the close-windows message was withdrawn.

Preserve unrelated dirty work and the protected PROJECT_LOG history. Never use
`git add -A`. A stale owned fixture `f4abd3dcc4f9440c84239a5bb82ebf01` still has
one asset and unverified database cleanup; its auth file was removed. Inspect
`output/builder-verification/stale-builder-fixture.json` and clean only through
verified owning lifecycle/identity checks. Preserve other sessions' auth/artifacts.

# Repository rules

## Start here

- Read [pending_log.md](pending_log.md) for tasks and ownership, then
  [PROJECT_LOG.md](PROJECT_LOG.md) for compact verified results and observations, and the
  [documentation index](docs/00-DOCUMENTATION_INDEX.md). Open only documents relevant
  to the task. Detailed engineering requirements live in
  [docs/28-ENGINEERING_RULES.md](docs/28-ENGINEERING_RULES.md).
- Claim exact files/hunks before editing. Preserve unrelated dirty work and protected
  data; serialize shared database, device, artifact and browser operations.
- Before starting every user-assigned task in any session or chat, record or update
  it in `pending_log.md`. Reuse its existing entry; keep the outcome, owner/files,
  next action and open gates brief. This is the sole pending-task record; do not
  duplicate pending work in `PROJECT_LOG.md`.
- On completion, remove the task from `pending_log.md` and add only a compact
  completed result or useful observation to `PROJECT_LOG.md`. Clean both before
  closing the task; retain other unfinished tasks. With none left, pending contains
  only its heading and `None.`. Keep detailed history in Git or its owning guide.
- Keep instructions and documentation short: current decisions, constraints, gaps
  and recovery actions. Keep completed history in Git; retain concise evidence
  points needed to assess current acceptance. Do not copy prompt transcripts or raw logs.
- Resolve routine implementation choices autonomously within the owning contracts.
  Scope work by outcomes and acceptance gates; do not seek approval for reversible
  work already authorized. Durable preferences belong here and in their owning guide.
- Development is performed through Codex. Optimize supported agent authoring and
  verification workflows; measure Codex runs with command waits and reuse disclosed.
  Human stopwatch walkthroughs are optional and never a delivery dependency.

## Non-negotiable boundaries

- Verify facts directly. Authority order: migrations, OpenAPI, compiled registries,
  typed configuration, code/tests. Report conflicting authorities before proceeding.
- One authority per fact or capability. Use reusable Core/shared behavior and typed,
  bounded configuration; no instance-specific exceptions or duplicate contracts.
- API/database: `api`; browser: `web`; shared contracts: `core`; extensions:
  `plugins`, `themes`, `languages`, `marketplace`. Keep their lifecycles separate.
- Retain Node.js and one web/API listener (`WEB_HOST:WEB_PORT`, default
  `127.0.0.1:3000`); probe `/ready`, `/api/v1/info`, `/login`. Preserve public
  WordPress-style extension APIs. Community business behavior stays Plugin-owned.
- Clean cutovers only. Compatibility needs explicit approval, owner, expiry and
  removal criteria. Update producers, consumers, contracts, migrations and docs together.
- Forced RLS, trusted tenant/requester context, transactions and safe replay are
  required. Bound resource use, retries and lifetimes; protect secrets and personal data.
- Use shared semantic UI, the typed Site Design System, declarative templates and
  catalog/translation authorities. Fix shared causes; preserve accessible responsive
  states and stable URLs. Follow [UI rules](docs/15-UI_EXPERIENCE_RULESET.md).
- Keep all UI layouts compact: group related controls, remove unnecessary rows and
  repeated labels, and tighten unused spacing before adding more chrome. Review
  row count, alignment and whitespace until the composition is clear and balanced;
  preserve readable hierarchy, 44px touch targets, keyboard access and responsive wrapping.
- During UI development, run `node tools/platform.mjs dev` as the single source
  of truth. It uses Vite's live module reload, so do not start a production
  bundle or keep hand-built `web/dist` and `.web-production-*` copies beside it.
  Use `node tools/platform.mjs start` only for an explicit production build;
  the launcher owns cleanup of obsolete generated bundles.

## Complete and verify

- Deliver requested behavior end to end. A visible control must validate, save,
  survive reload, and produce its advertised effect through the owning contracts;
  local-only mock behavior is not completion unless explicitly requested.
- Keep the full requested scope open until its acceptance gates pass. Do not
  silently reduce an all-screen audit to one example, weaken tests, bypass
  translations, or defer authorized dependencies. Report implemented, verified,
  and remaining work separately; never claim completion with known gaps.
- After changing UI composition, inspect the rendered result at all required
  viewports, including newly opened tabs and dialogs. Check width, alignment,
  whitespace, overflow, and save/reload behavior; source assertions alone do not
  establish visual or functional acceptance. Follow the owning [UI rules](docs/15-UI_EXPERIENCE_RULESET.md).
- Define the bounded outcome, owners, dependencies, exclusions and acceptance matrix
  before implementation. Finish the whole slice before starting tests.
- Prioritize module isolation: deliver one owning module end to end through its
  public contracts. List affected consumers before changing shared Core behavior;
  verify them together and keep unrelated modules outside the change. Follow
  [module delivery](docs/09-ROADMAP.md#priority-1-module-isolation) and keep the
  next module, dependencies and open gates current in `pending_log.md`.
- Prefer larger end-to-end batches that complete UI, UX, layout, flows, persistence,
  recovery and testing together. Delegate independent work with exact ownership;
  root reconciles once before combined acceptance. Audit contracts and edge cases
  upfront and inspect the rendered result to achieve production-quality delivery
  and prevent avoidable rework. Speed comes from reuse, parallel work and batching,
  never reduced scope or weaker checks. Use smaller slices when required to isolate
  a regression or protect data; do not call a batch complete with known gaps.
- Freeze relevant source files during rendered acceptance; finish and reconcile
  agent edits first so live module reload cannot invalidate browser evidence.
- Audit normal, offline, stale, missing, partial, reconnect, retry, duplicate/concurrent,
  queue/storage-full, reboot, timeout, cancellation and dependency-failure paths.
  Include recovery, cleanup, authorization, tenancy, malformed input and expiry;
  explain cases that do not apply.
- Run focused checks, then root/full workspace regression and applicable types,
  lint, build, migration/OpenAPI, database/query-plan, security, resource and browser
  gates. Serialize tests sharing fixtures. Partial passes never close unfinished work.
- Playwright is rendered UI acceptance: committed `.playwright/cli.config.json`,
  one reused authenticated context, before/after snapshots, required four viewports,
  keyboard, overflow, console and requests. Evidence/auth stays under ignored
  `output/playwright/`; remove auth afterward. Details: [engineering rules](docs/28-ENGINEERING_RULES.md#ui-and-design).
- Use free/open-source reproducible required tooling. Delegate bounded independent
  work when useful and available; root owns reconciliation and final acceptance.
- Record concise completed results in `PROJECT_LOG.md`, remove completed pending
  entries, and keep open gates only in `pending_log.md`; then commit/push verified coherent
  milestones without unrelated files. Follow [acceptance workflow](docs/09-ROADMAP.md#complete-feature-acceptance-workflow).

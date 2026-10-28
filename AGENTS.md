# Repository rules

## Start here

Read [pending work](pending_log.md), [verified observations](PROJECT_LOG.md) and
[documentation index](docs/00-DOCUMENTATION_INDEX.md). Read only task-relevant
sections; use headings/search before loading a long guide. Detailed requirements
in [engineering rules](docs/28-ENGINEERING_RULES.md) remain mandatory.

- Before every task/session, record or reuse its `pending_log.md` entry: outcome,
  owner/files, dependencies, next action and open gates. Claim exact files/hunks;
  preserve unrelated changes/protected data and serialize shared stateful work.
- Pending is the sole unfinished-task record. At completion remove the entry,
  retain other tasks and add only a compact verified result/observation to
  `PROJECT_LOG.md`. Empty pending contains its heading and `None.`.
- Keep docs to current contracts, decisions, gaps and recovery. Remove completed
  narratives/transcripts/raw logs and repeated rules; link the owning authority.
  Detailed history belongs in Git. Prefer task-focused files to repeated context.
- Resolve routine authorized choices autonomously. Development uses Codex;
  measurements disclose waits, failed attempts and cache/dependency reuse. Human
  stopwatch walkthroughs are optional.

## Non-negotiable boundaries

Verify migrations → OpenAPI → compiled registries → typed configuration →
code/tests; report authority conflicts. One authority per fact/capability,
typed bounded configuration, no instance-specific exceptions.

Retain Node.js, one `WEB_HOST:WEB_PORT` listener (default `127.0.0.1:3000`) and
`/ready`, `/api/v1/info`, `/login` probes. API/database stays in `api`, browser
in `web`, shared contracts in `core`; Plugin/Theme/Language/Marketplace lifecycles
stay separate. Preserve public WordPress-style APIs and Plugin-owned business
behavior. Follow [package boundaries](docs/27-CORE_AND_SHARED_PACKAGES.md).

Require forced RLS, trusted tenant/requester context, transactions, safe replay,
bounded resources and private-data protection. Clean cutovers only; compatibility
needs explicit approval, owner, expiry and removal criteria. Update producers,
consumers, contracts and docs together. Shared semantic UI, typed Site Design
System and translation/catalog authorities govern presentation.

## Complete and verify

- Define outcome, owners/files, dependencies, exclusions, consumers and acceptance
  matrix first. Deliver one owning module end to end; shared changes update and
  verify affected consumers together. Delegate independent files; root reconciles.
- Audit and finish the entire slice before test commands: normal, offline, stale,
  missing, partial, reconnect, retry, duplicate/concurrent, queue/storage-full,
  reboot, timeout, cancellation, dependency failure, auth/tenancy, malformed input,
  expiry and cleanup. Explain not-applicable cases.
- Visible controls must validate, persist, reload and perform their effect.
  Keep full scope open; do not weaken tests, bypass translations or silently defer
  dependencies. Report implemented, verified and remaining separately.
- UI must be compact and professionally composed: fit related content in one
  aligned row when it remains readable; remove unnecessary rows, padding and
  repeated chrome. Use shared Site radius tokens consistently for equivalent
  controls/surfaces; no page-specific corner overrides.
  Trial native Radix Themes defaults in Form Builder; field-relative hover/focus controls
  follow the [UI rules](docs/15-UI_EXPERIENCE_RULESET.md).
  Review the complete layout, states and shared consumers before
  implementation to prevent avoidable rework. Preserve accessible controls and
  responsive/localized behavior; follow the [UI rules](docs/15-UI_EXPERIENCE_RULESET.md).
  Modern, polished visual quality is required acceptance: functional tests alone
  cannot pass a visually unfinished or inconsistent surface.
- After implementation run focused checks, then root/full regression and
  applicable types/lint/build/contracts/database/security/resource/browser gates.
  Partial passes and known required gaps cannot close a milestone.
- UI development uses `node tools/platform.mjs dev`; no competing production
  bundle or hand-built `web/dist`/`.web-production-*`. Freeze source for rendered
  acceptance. Follow [UI rules](docs/15-UI_EXPERIENCE_RULESET.md) and
  [Playwright requirements](docs/28-ENGINEERING_RULES.md#ui-and-design): four widths,
  reused auth, snapshots, keyboard/touch, overflow, console/requests, all changed
  tabs/dialogs and save/reload. Keep evidence ignored and remove auth afterward.
- Use free/open-source reproducible required tooling. Follow the
  [acceptance workflow](docs/09-ROADMAP.md#complete-feature-acceptance-workflow),
  clean task logs, then commit/push only the verified coherent milestone.

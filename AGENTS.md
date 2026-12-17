# Film Tracker - Contributor guidance

## Code Review Rules

- Review the PR diff for actionable correctness, security, data-loss, and deployment regressions; cite the changed file/line and concrete impact.
- Preserve authentication boundaries, persisted data compatibility, and the project's documented build/test/deploy contracts. Adapt shared patterns to this project's stack.
- Report missing behavioral coverage where it would catch a specific regression; leave formatting and mechanical checks to CI.

## Spec-driven development

This repo uses [OpenSpec](https://github.com/Fission-AI/OpenSpec) with OpenCode as the tool.
Specs live in `openspec/specs/` and proposals in `openspec/changes/`. Start a change with
`openspec-propose`, implement it with `openspec-apply-change`, and finish with `openspec-archive-change`.

Plans are reviewed in GitHub. Creating a change branches `openspec/<change-name>/plan` from an up-to-date
`main`. When the planning artifacts are complete and validate, the agent opens a pull request titled
`<change-name> - plan` and stops. Implementation starts only after that pull request is merged.

Implementation goes one task at a time: one task (a numbered checkbox such as `1.1` in `tasks.md`; the
`## N.` groups are milestones) per session and per pull request. Apply checks that no PR for the change is
still open, branches from an up-to-date `main`, implements only the next task, opens a PR and stops. After the PR is merged, start a new session for the next task.
Both are set in `openspec/config.yaml` (`rules.tasks`, `operations.apply` and the `lifecycle` actions), not
in the skill files, so `openspec update` does not overwrite them.
The OpenSpec workflow skills are committed in `.agents/skills/openspec*`. To refresh them after an
OpenSpec upgrade, run `npx @fission-ai/openspec@latest update` and commit the result.

## Agent skills

Third-party skills are installed for OpenCode with the [`skills`](https://github.com/vercel-labs/skills)
CLI. They go into `.agents/skills/`, are pinned in `skills-lock.json`, and are not committed.
`skills.config.yaml` sets OpenCode as the default agent and makes the CLI keep each skill's
`.gitignore` entry (between `# skills:start` and `# skills:end`). After cloning, restore them with:

```bash
npx skills install
```

Add a skill with `npx skills add <owner/repo> --skill <name> -p -y`, and update them with
`npx skills update -p`. Don't edit installed skills or their `.gitignore` block by hand.

The project's own skill, `.agents/skills/architecture`, is committed. It holds the house engineering
principles: KISS, no over-engineering or premature design or optimization, DRY, deep modules,
modular design, strategic programming, TDD, functional style and the Boy Scout Rule. It also says
which wins when the installed skills disagree. Follow it for every change.

Follow the `delivery` skill for any change to `.github/`, `scripts/`, Dockerfiles or deployment.
When filling in its templates, use these Film Tracker values:

- App name (replaces the `my-app` placeholder): `film-tracker`
- Owner (replaces `OWNER`): `mucsi96`
- The optional `extension/` (Chrome MV3) component is in scope.

| Area | Skills | Source |
| --- | --- | --- |
| Rust | `rust-best-practices` | apollographql/skills |
| Rust backend / Tokio | `rust-tokio`, `rust-axum`, `rust-errors`, `rust-reliability`, `rust-observability`, `rust-security`, `rust-testing` | dankosik/rust-backend-skills |
| Rust ORM | `sea-orm` (SeaORM 2.x: entities, migrations, queries, transactions) | pedromneto97/custom-skills |
| React | `vercel-react-best-practices`, `vercel-composition-patterns` | vercel-labs/agent-skills |
| Server state | `react-query` (TkDodo's guides) | umxr/react-query-skills |
| UI / design | `shadcn` | shadcn/ui (official) |
| UI / design | `frontend-design` | anthropics/skills |
| UI / design | `web-design-guidelines` | vercel-labs/agent-skills |
| Testing | `test-behavior-not-implementation` (Testing Trophy) | b4r7x/agent-skills |
| Testing | `vitest-testing` (Vitest 4, Browser Mode, Playwright provider) | axross/skills |
| Testing | `tdd` (red-green-refactor) | mattpocock/skills |
| Chrome extension | `chrome-extensions` (Manifest V3, official) | googlechrome/modern-web-guidance |
| Architecture | `software-design-philosophy` (deep modules, strategic programming), `clean-code` | wondelai/skills |
| Architecture | `codebase-design` (deep-module vocabulary, used by `tdd`) | mattpocock/skills |
| Architecture | `architecture` (house principles, committed) | this repo |
| Delivery | `delivery` (CI, hosting, versioning, deployment, templates) | mucsi96/delivery-skill |

Test infrastructure (PostgreSQL, mocks of external services) runs in Podman pods described as Kubernetes
YAML and started with `podman kube play`, locally and in CI. Don't use testcontainers or Docker Compose.

## Design

`DESIGN.md` is the design source of truth. It is derived from the `--bt-*` palette of
`@mucsi96/react-ui` and `@mucsi96/angular-material-theme`. `design/shadcn-theme.css` maps
shadcn/ui's theme variables onto that palette. Use it as the app's Tailwind theme.

## Codex automation

Use native Codex GitHub reviews and `@codex` PR tasks with ChatGPT sign-in.
Setup: https://github.com/mucsi96/skeleton-app/blob/main/docs/codex-automation.md

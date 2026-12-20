# Proposal

## Why

The test pod publishes fixed host ports (8150, 8152–8155) under a fixed pod name, `film-tracker-test`. So it
cannot start while another app's test pod holds those ports (`daily-news-test` holds 8150, 8152 and 8153),
and two checkouts of film-tracker (worktrees) cannot run their e2e suites side by side. Worse, a second
`scripts/pod_up.sh` tears down the first checkout's pod. Parallel worktrees are now the normal way of working,
so the suite has to stop assuming it owns the machine.

## What Changes

- Traefik also routes the three HTTP mocks, under `/_mock/oidc`, `/_mock/rtl` and `/_mock/tmdb`, so the
  mocks no longer publish host ports. The OIDC route keeps the `localhost:8153` host, so tokens still carry
  the issuer the server expects.
- Podman picks free host ports for the two remaining published ports, Traefik and PostgreSQL. Both bind only
  `127.0.0.1`.
- Each checkout gets its own pod name, so pods from different checkouts never replace each other.
- Each pod runs the images its own `pod_up.sh` built, not whatever a parallel build last tagged
  `localhost/film-tracker-*:test`.
- `scripts/pod_up.sh` writes the pod's address to `test/.pod.env` (gitignored): the base URL, the PostgreSQL
  port and the pod name. The test suite, `scripts/pod_down.sh` and the CI log step read it instead of
  hard-coded ports and names.
- The `testing` and `server-stack` skills stop naming `:8150` and describe the address file.

## Capabilities

### New Capabilities

None. The change sets `skip_specs: true` because only the test harness changes.

### Modified Capabilities

None.

## Impact

- `test/test-pod.yaml`, `test/traefik-routes.yaml`, `scripts/pod_up.sh`, `scripts/pod_down.sh`, `.gitignore`.
- Test helpers that hard-code an address or the pod name: `playwright.config.ts`, `db.ts`, `auth.ts`,
  `rtl.ts`, `tmdb.ts`, `capture.ts`, `extension.ts`, `pod.ts` and the `*.api.test.ts` files.
- `.github/workflows/pipeline.yml`: the pod-log step reads the pod name from `test/.pod.env`.
- `.agents/skills/testing/SKILL.md` and `.agents/skills/server-stack/SKILL.md` (committed project skills).
- It departs from the installed `delivery` skill, which says "Traefik … on host port 8150". The skill's
  `pod_up.sh` template and text are updated in its own repository after this change lands (see tasks,
  "Workflow follow-up").
- No app, extension or server code changes. No new dependencies: Podman chooses the ports, and Node's
  built-in `util.parseEnv` reads the file.

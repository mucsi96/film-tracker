# Design

## Context

`test/test-pod.yaml` publishes Traefik on 8150, PostgreSQL on 8152, mock OIDC on 8153, mock RTL+ on 8154 and
mock TMDB on 8155. These ports and the pod name `film-tracker-test` are hard-coded in about a dozen test files,
in `scripts/pod_up.sh`/`pod_down.sh` and in the CI pod-log step. `pod_up.sh` starts the pod and exits, and the
suite runs later, possibly many times. CI runs the same script with `SKIP_BUILD=1` against images loaded from
tarballs tagged `localhost/film-tracker-*:test`.

Two constraints shaped the approach:

- The mock OIDC provider takes the token issuer from the request's `Host` header. The server requires the
  issuer to be exactly `OIDC_ISSUER` (`http://localhost:8153/default`, `server/src/auth.rs`). It reaches the
  mock inside the pod.
- The extension accepts plain HTTP for its API address only when the host is `localhost`
  (`extension/src/options/settings.ts`).

## Goals / Non-Goals

**Goals:**
- Any number of film-tracker checkouts, and other apps' test pods, run their pods and suites at the same time.
- The suite finds its pod without anyone choosing or configuring a port.
- CI keeps running exactly `scripts/pod_up.sh` followed by `npm test`.

**Non-Goals:**
- Readable per-checkout hostnames such as `name.localhost`. An optional `portless alias` can add one for
  humans later, without the tests depending on it.
- Running several suites against one pod. Each pod still serves one suite with one worker.
- The `film-tracker-dev-db` development pod.

## Decisions

### Podman picks the host ports

`pod_up.sh` runs `podman kube play --publish 127.0.0.1::80 --publish 127.0.0.1::5432`, with no `hostPort`
in the yaml. Podman binds a free port at once, and `podman port <pod>-traefik 80` (and `… 5432`) reads it
back.

Alternatives considered:
- **portless.** Tried it. It routes HTTP only, so PostgreSQL is not covered. It needs a long-running wrapper
  around a script that exits, and Node 24 with a proxy daemon. Through its proxy the OIDC issuer changes,
  and the extension rejects `*.localhost` over HTTP.
- **Our own allocator (bind port 0, release it, pass the number to Podman).** There's a gap between the
  release and Podman's bind, and two checkouts starting together is exactly when another process takes the
  port. It would also be one more tool to build and install.
- **Fixed port offset per checkout.** Needs someone to hand out offsets, and still clashes with other apps.

Binding `127.0.0.1` instead of `0.0.0.0` also stops the test database being reachable from the network.

### The mocks sit behind Traefik, not on host ports

`test/traefik-routes.yaml` gains three routers: `/_mock/oidc` to `127.0.0.1:8153`, `/_mock/rtl` to `:8154` and
`/_mock/tmdb` to `:8155`. Each strips its prefix and has a priority above the `document` and `client`
routers. Without that, the extension tests' RTL+ page fetches, which carry document headers, would go to the
SPA. The OIDC router also sets `Host: localhost:8153`. Checked by hand: the discovery document fetched
through Traefik then reports issuer `http://localhost:8153/default`, so the tokens from `getAccessToken()`
pass the server's issuer check unchanged. The containers keep their fixed in-pod ports; only the host
publishing goes away.

That leaves two published ports instead of five. Publishing the mocks on Podman-chosen ports would also work
for RTL+ and TMDB, but not for OIDC, because a random host port changes the issuer.

### `test/.pod.env` is the hand-off, and `test/pod.ts` owns it

`pod_up.sh` writes `POD_NAME`, `BASE_URL=http://localhost:<port>` and `DB_PORT=<port>` as plain `KEY=value`
lines. That form works for bash's `.` (used by `pod_down.sh` and CI) and for Node's `util.parseEnv`.

`test/pod.ts` already controls the pod's containers. It becomes the one module that knows where the pod is:
it reads the file once and exports `pod.name`, `pod.baseUrl` and `pod.dbPort`. When the file is missing, it
throws "Start the test pod with scripts/pod_up.sh". Every other helper builds its URLs from `pod.baseUrl`:
the API at `/api`, the mocks at `/_mock/<name>`, the extension's `host_permissions` and the API address the
capture tests type. `playwright.config.ts` takes its `baseURL` from it too. Env vars were rejected: they die
with the `pod_up.sh` process, so they would force every test command to run inside it.

`pod_down.sh` removes the file, so a stale address fails with the hint rather than a refused connection.

### One pod name per checkout

`POD_NAME=film-tracker-test-<checkout>`, where `<checkout>` is the checkout directory's basename, lowercased
and reduced to `[a-z0-9-]`. The name is readable in `podman pod ps` and stable across runs, so `pod_up.sh`
still replaces its own previous pod.

`pod_up.sh` writes `test/.pod.yaml` (gitignored) from `test/test-pod.yaml`, with the name substituted.
`pod_down.sh` runs `podman kube down test/.pod.yaml`. The `hostPath` volumes stay relative to the checkout,
so `test/storage` and `client/dist` are already separate per checkout.

### Each pod runs the images its own build produced

Every checkout tags its builds `localhost/film-tracker-*:test`. If checkout B finishes a build between A's
build and A's `kube play`, A's pod runs B's code. When `pod_up.sh` builds, it passes `--iidfile` to each
`podman build` and substitutes the image IDs into `test/.pod.yaml`. With `SKIP_BUILD=1` (CI, or a reuse on
purpose), the `:test` tags stay. Checked by hand: `kube play` runs a container from a bare image ID.

## Risks / Trade-offs

- [The address changes on every `pod_up.sh`, so a browser tab or bookmark on `:8150` goes stale]
  → `pod_up.sh` prints the URL at the end, as it does now.
- [Two checkouts with the same directory basename get the same pod name and replace each other]
  → Rare with worktree directories named after branches or tasks. If it happens, rename a directory.
  A path hash would avoid it but make the name unreadable.
- [Pods from before this change keep their name `film-tracker-test` and their ports]
  → One-time `podman pod rm -f film-tracker-test`, noted in the PR of the step that renames the pod.
- [Builds referenced only by ID leave untagged images behind] → Podman already accumulates these.
  `podman image prune` clears them when no pod uses them.
- [The test Traefik config gains routes that the production gateway doesn't have] → They're under `/_mock/`,
  exist only in `test/traefik-routes.yaml`, and the gateway-mirroring routes stay unchanged.

## Migration Plan

Each task merges on its own with CI green: first the mocks move behind Traefik, then the address file, then
the chosen ports and pod name, then the image IDs. Rolling back is a revert of the step. After the
port-and-name step, a developer removes the old `film-tracker-test` pod once.

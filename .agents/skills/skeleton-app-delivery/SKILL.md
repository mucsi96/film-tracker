---
name: skeleton-app-delivery
description: Film Tracker's CI, hosting, versioning and deployment contract, taken from mucsi96/skeleton-app. Use when adding or changing anything under .github/ (workflows, Dependabot), scripts/ (deploy, kubeconfig, pod, install), Dockerfiles, rust-toolchain.toml, the Podman test pod, Helm releases, Azure Storage static hosting, Key Vault secrets, release tags or image publishing. Also use when setting up a new deployable component (server, client, Chrome extension), and when reviewing a PR for build, release or deploy regressions.
---

# Skeleton App delivery patterns

Film Tracker ships the same way as [mucsi96/skeleton-app](https://github.com/mucsi96/skeleton-app), and so do Cooking and Observatory.
The skeleton's `main` branch is the source of truth. This skill summarizes it and maps it onto Film Tracker's stack (Rust/Tokio API, React + Vite SPA, Chrome extension).

## Work from the live skeleton, not from memory

Before you create or change a delivery file, read the skeleton's current version of it and copy it, then adapt it. Don't write a new version from scratch.

```bash
gh api repos/mucsi96/skeleton-app/contents/<path> --jq .content | base64 -d
```

| Concern | Skeleton file |
| --- | --- |
| CI/CD pipeline | `.github/workflows/pipeline.yml` |
| Weekly diff page | `.github/workflows/pages.yml` |
| Dependency updates | `.github/dependabot.yml` |
| Deployment | `scripts/deploy.sh`, `scripts/pull_kubeconfig.sh` |
| Static client publishing | `scripts/prepare-client.mjs` (+ `prepare-client.test.mjs`), `docs/static-hosting.md` |
| Local / E2E environment | `scripts/pod_up.sh`, `scripts/pod_down.sh`, `scripts/dev_db_up.sh`, `test/test-pod.yaml`, `test/traefik*.yaml` |
| Project dependencies | `scripts/install_dependencies.sh` (Film Tracker doesn't use the skeleton's `flake.nix` / `.envrc`) |
| Release rules in prose | `AGENTS.md` ("Release and image publishing", "Build Configuration and Document Authentication") |

The skeleton's `main` currently runs Angular and Spring Boot/GraalVM. Keep its structure and adapt only the parts that depend on the stack:

| Skeleton (Spring/Angular) | Film Tracker (Rust/React) |
| --- | --- |
| `mvn` native build, `SPRING_PROFILE` build arg, one image per profile | `cargo build --release --locked`; **one image for all environments**, environment chosen at runtime by env var |
| Smoke check `-XX:PrintFlags=` | Smoke check `--version` (the binary must support it) |
| Helm chart `mucsi96/spring-app` | Helm chart `mucsi96/rust-app` (distroless Rust, `/healthz` probes) |
| Angular build | Vite build (`npm run lint && npm run build`) |
| Liquibase | SeaORM migrations (see the `sea-orm` skill), run at startup before `/healthz` reports ready |
| No server/client unit-test jobs (E2E only) | Film Tracker also runs its own Rust and Vitest suites in CI (see `openspec/config.yaml`) |

Check chart versions against `https://mucsi96.github.io/k8s-helm-charts/index.yaml`. Don't guess them.
If something you need isn't covered by the skeleton, say so in the PR. Pick the smallest extension that fits the patterns below, and don't invent a parallel mechanism.

## CI: `.github/workflows/pipeline.yml`

There is one workflow named `Pipeline`. Each push to `main`, each `pull_request` and each `workflow_dispatch` runs the same graph:

```
check-server ─┐
build-server-image ─┤
build-client ───────┼─► test-e2e ─► publish-server ─┐
build-<mocks>-image ┘              publish-client ─┼─► deploy
                                    publish-extension ┘ (Film Tracker only)
```

- Top-level `permissions: contents: read`. Each job asks for more only when it needs it: `packages: write`/`contents: write` to publish, `id-token: write` to deploy.
- The workflow uses `concurrency: pipeline-${{ github.ref }}` and doesn't cancel. Build and test jobs have their own concurrency groups with `cancel-in-progress: true`. Publish and deploy jobs use `cancel-in-progress: false`, and deploy's group is not tied to a ref (`${{ github.workflow }}-deploy`), so rollouts run one at a time.
- Every job sets `timeout-minutes`.
- `check-server`: install the toolchain from `rust-toolchain.toml` (`dtolnay/rust-toolchain@<pinned>` with rustfmt and clippy) and use `Swatinem/rust-cache` for `server`. Then run `cargo fmt --all --check`, `cargo clippy --locked --workspace --all-targets -- -D warnings` and the Rust tests.
- Image builds use `docker/setup-buildx-action` and `docker/build-push-action`, tagged `localhost/film-tracker-<name>:test`. They write `type=docker,dest=/tmp/<name>-image.tar`, use a GHA cache with one `scope` per image, and upload a `<name>-image` artifact with `retention-days: 1`.
- `build-client`: `actions/setup-node` with npm cache keyed on `client/package-lock.json`, then `node --test scripts/prepare-client.test.mjs`, `npm ci`, lint, tests and build. Upload `client/dist` as the `client-static` artifact. **This tested artifact is what gets released and deployed**, so later jobs must never rebuild the client.
- `test-e2e` needs every build job. It installs test deps, uses a cached Chromium (`~/.cache/ms-playwright` keyed on the Playwright version), downloads only `pattern: "*-image"` plus `client-static`, and runs `podman load` on each tarball. It then runs the server binary's smoke check, `SKIP_BUILD=1 scripts/pod_up.sh` and `npx playwright test`. On failure it uploads `test/test-results`, and it always dumps the pod's container logs.
- Publish and deploy jobs run only when `github.ref == 'refs/heads/main' && github.event_name != 'pull_request'`.
- Action versions are pinned to a major version. Dependabot bumps them, so don't hand-edit them in unrelated PRs.

## Versioning and releases

- Each deployable component is versioned on its own with `mucsi96/get-next-version@main`. Check out with `fetch-depth: 0` and pass a `prefix` set to the component name (`server`, `client`, `extension`) and `src` set to its directory. Versions are plain integers and tags are `<prefix>-<N>`. There is no SemVer, no version in `Cargo.toml` or `package.json` driving releases, and no manual tagging.
- `hasNextVersion == 'true'` is the **only** gate for publishing. Without changes the action still returns the current `version` and `tag`, and deploy uses that.
- Releases use `softprops/action-gh-release` with `tag_name: steps.get_next_version.outputs.tag`, `target_commitish: ${{ github.sha }}` (the tested commit, even if `main` has moved on) and `generate_release_notes: true`.
- Publish jobs expose `outputs.version`. Deploy reads `needs.publish-server.outputs.version` directly and never looks up tags itself.

### Server image (GHCR)

- The image is `ghcr.io/${{ github.repository }}-server:<version>`. Log in with `docker/login-action` using `github.actor` and `secrets.GITHUB_TOKEN`, with `packages: write` set on the job.
- Build with `load: true`, run the smoke check on the exact image, then `docker push`. Never use build-and-push: an image that can't start must never reach GHCR.
- Add the label `org.opencontainers.image.source=https://github.com/${{ github.repository }}` in the build, and add the same `LABEL` in the Dockerfile. The GHCR package must be **public** so Kubernetes can pull it anonymously.
- Dockerfile: a build stage pinned to the same Rust version as `rust-toolchain.toml` that runs `cargo build --release --locked`, then `gcr.io/distroless/cc-debian12:nonroot` with `USER 65532:65532`, `EXPOSE 8080` and the binary as `ENTRYPOINT`. Config files may be baked in. Secrets never are.

### Client and extension artifacts

- `publish-client` downloads the tested `client-static`, tars it into `client-static.tar.gz` and attaches it to the `client-<N>` release. The client has no Dockerfile and no image.
- Film Tracker extension: the Chrome extension follows the same pattern. Build and test it in CI, then attach the zipped MV3 bundle to an `extension-<N>` release. Publishing to the Chrome Web Store is a separate, explicit decision and isn't part of this pattern.

## Hosting

- **API**: Kubernetes, Helm chart `mucsi96/rust-app`, served on the app hostname under `basePath=/api`. The chart provides non-root, read-only root FS, dropped capabilities and `/healthz` liveness and readiness. `/healthz` turns healthy only after migrations have run, and it checks database access.
- **Database**: PostgreSQL provided by the platform (`postgres-db` chart), reached through Key Vault secrets (`db-url`, `db-username`, `db-password`). Migrations must never reseed or overwrite existing data.
- **SPA**: Azure Storage. `index.html` lives in the `$web` container and everything else in the public-read `assets` Blob container, with CORS limited to the app origin. The `mucsi96/static-client-app` chart (`staticOrigin` = `client-storage-config.hostname`) authenticates documents and rewrites deep links. Production has no client Deployment. Vite uses relative asset imports, and the document base stays `/`.
- **Auth**: the platform's oauth2-proxy (Entra) owns login and HttpOnly sessions. Both charts receive `auth` from `forward-auth-config.auth`. The API still validates the JWT signature, issuer, audience, expiry, scope and role, and keeps CSRF checks on for unsafe methods. The SPA has no OAuth code.
- **Config and secrets**: Azure Key Vault. In production the server reads its secrets from `AZURE_KEYVAULT_ENDPOINT` through Azure workload identity (the chart's `serviceAccountName`). Development and test take explicit env vars. Fail fast when a value is missing; never fall back to a default.

## Deployment

The `deploy` job (`needs: [publish-server, publish-client, ...]`, `permissions: id-token: write, contents: read`) runs these steps:

1. `azure/login` with OIDC. Secrets are `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_KEYVAULT_NAME` and `TWINGATE_SERVICE_KEY`. Nothing else, and no storage keys or SAS tokens.
2. Read `client-storage-config` (`account_name`, `hostname`, `assets_base_url`) and `hostname` from Key Vault. Run `node scripts/prepare-client.mjs client-static client-publish "$assets_url" "https://$hostname"`, which rewrites only the asset URLs in the HTML.
3. Inside `azure/cli`, with `--auth-mode login`, run these in order: `delete-batch` on `$web`, `delete-batch` on `assets`, `upload-batch` of the assets with `public, max-age=31536000, immutable`, the manifest uploaded again as `application/manifest+json`, and **last** `index.html` into `$web` with `no-store`. The short downtime while this runs is accepted.
4. `azure/use-kubelogin` and `twingate/github-action`, then `scripts/deploy.sh` with `SERVER_IMAGE=ghcr.io/${{ github.repository }}-server:${{ needs.publish-server.outputs.version }}`.

`scripts/deploy.sh` must keep these properties:

- Start with `set -euo pipefail`, and require every input with `: "${VAR:?...}"`.
- Reject `SERVER_IMAGE` unless it is a GHCR numbered tag or a `@sha256:` digest. Never deploy `latest`.
- Write the kubeconfig to `mktemp /dev/shm/...` with a `trap` that removes it. `pull_kubeconfig.sh` reads it from the `k8s-config` Key Vault secret and sets the namespace.
- `helm repo add mucsi96 https://mucsi96.github.io/k8s-helm-charts --force-update`, with chart versions pinned as variables. Before upgrading, run `helm status` on the auth release and `helm show chart` on each pinned chart.
- `helm upgrade --install --reset-values --wait` with `--set-string image=...`, `host`, `basePath=/api`, `--set-json auth=...`, `clientId`, `serviceAccountName`, `env.AZURE_KEYVAULT_ENDPOINT`. Set memory requests and limits and set `resources.limits.cpu=null`. Size the requests from measured idle usage, and leave a comment saying why.
- The client release passes only `staticOrigin`, `host` and `auth`. Don't pass generated policy lists or `runtimeConfig`.

## Local development and E2E

- **No Nix.** Don't add `flake.nix`, `flake.lock` or `.envrc`, even though the skeleton has them. Developers install the tools on their own system: rustup, Node, Podman, plus jq, kubectl, helm and az for deployment work. Toolchain versions are pinned in the repo: Rust in `rust-toolchain.toml` (rustup picks it up automatically), Node to the version CI uses.
- `scripts/install_dependencies.sh` installs the per-project dependencies.
- `test/test-pod.yaml` runs one Podman pod with Traefik (the single entry point), Postgres, the server image, mocks (OIDC via `mock-oidc-provider`, and any external APIs), and stock nginx mounting `client/dist`. Every container has a probe.
- `scripts/pod_up.sh` builds the images in parallel unless `SKIP_BUILD=1` is set, then runs `podman kube play`. It waits on `podman healthcheck run` for each container and fails fast with logs if one exits. `pod_down.sh` reverses this. `dev_db_up.sh` starts a standalone dev database.
- Playwright fixtures mock gateway identity. Don't run oauth2-proxy or Redis locally.

## Housekeeping

- `.github/dependabot.yml`: a single `multi-ecosystem-group` (`all-dependencies`), weekly on Monday at 06:00 Europe/Budapest, labelled `dependencies` with commit prefix `chore`. It covers `cargo` (`/server`), `npm` (each package directory, `versioning-strategy: increase`), `docker` (Dockerfiles and the test pod, with explicit `allow`s) and `github-actions`. Use Dependabot, not Renovate.
- `.github/workflows/pages.yml` publishes the last two weeks of commits and diff to GitHub Pages.
- `AGENTS.md` keeps the "Codex automation" pointer to the skeleton's `docs/codex-automation.md`.

## Review checklist

When a PR changes any delivery file, check these points:

- [ ] Publish and deploy still run only on `main` pushes, and only after `test-e2e` passes.
- [ ] Deploy uses the artifact and image that were tested; nothing is rebuilt after tests.
- [ ] Every publish step is gated by `hasNextVersion`, releases target `github.sha`, and deploy reads the publish job's `version` output.
- [ ] Image tags are numbered or digest-pinned, the source label is present, the smoke check runs before push, and no secrets or environment-specific builds go into the image.
- [ ] Permissions are per job and minimal, OIDC is used throughout, and no long-lived Azure or storage credentials appear.
- [ ] Static upload order is: delete both containers, upload assets, then upload index last with `no-store`.
- [ ] Helm uses `--reset-values --wait`, pinned chart versions that exist in the chart index, and `auth` from `forward-auth-config`.
- [ ] Each difference from the skeleton is deliberate and explained in the PR.

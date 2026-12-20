# Tasks

## 1. The suite finds its pod

- [x] 1.1 Make `scripts/pod_up.sh` write `test/.pod.env` (`POD_NAME`, `BASE_URL`, `DB_PORT`, `OIDC_URL`, `RTL_URL`, `TMDB_URL`), still with today's name and ports, and add it to `.gitignore`. Make `test/pod.ts` read it, exporting `pod.name`, `pod.baseUrl`, `pod.dbPort`, `pod.oidcUrl`, `pod.rtlUrl` and `pod.tmdbUrl`, and throw "Start the test pod with scripts/pod_up.sh" when the file is missing. Use it in `playwright.config.ts`, `db.ts`, `auth.ts`, `rtl.ts`, `tmdb.ts`, `capture.ts`, `extension.ts` (its `host_permissions`), the film-capture UI test's API address and the `*.api.test.ts` files. Make `scripts/pod_down.sh` and the CI pod-log step in `.github/workflows/pipeline.yml` take the pod name from the file, and make `pod_down.sh` delete it. Replace the fixed ports in the `testing` and `server-stack` skills with the address file. Verify: `grep -rnE "815[0-9]|film-tracker-test" test --include='*.ts'` finds nothing; `npm test` passes; running `npm test` after `scripts/pod_down.sh` fails with the hint; CI is green.
- [ ] 1.2 Make `getAccessToken()` in `test/auth.ts` call the OIDC mock through `node:http` with `Host: localhost:8153`, with a comment saying why. Make `scripts/pod_up.sh` render `test/.pod.yaml` (gitignored) with `POD_NAME=film-tracker-test-<checkout>` and play it with `--publish 127.0.0.1::<containerPort>` for 80, 5432, 8153, 8154 and 8155 (no `hostPort` left in `test/test-pod.yaml`). It reads the ports with `podman port` into `test/.pod.env` and prints the app URL. Make `scripts/pod_down.sh` run `kube down` on `test/.pod.yaml`. Update the `testing` skill's pod and "Ports" descriptions. Verify: while another pod holds 8150–8155, two worktrees each run `scripts/pod_up.sh` and `npm test` at the same time and both pass, the signed-in tests included; `scripts/pod_down.sh` in one leaves the other's pod running; CI is green. Note the one-time `podman pod rm -f film-tracker-test` in the PR.

## 2. Each pod runs its own build

- [ ] 2.1 Make `scripts/pod_up.sh` build every image with `--iidfile` and substitute the image IDs into `test/.pod.yaml`. Keep the `:test` tags when `SKIP_BUILD=1`. Verify: after `scripts/pod_up.sh` in worktree A, rebuild the server image in worktree B, then check that `podman inspect --format '{{.Image}}'` on A's server container still matches A's iidfile and A's `npm test` passes; CI (`SKIP_BUILD=1`) is green.

## Workflow follow-up

- Archive the change after its last step is merged.
- Lift the pattern into the `delivery` skill (mucsi96/delivery-skill):
  - `templates/pod_up.sh` and `templates/pod_down.sh`: pod name per checkout, Podman-chosen ports bound to `127.0.0.1` for every published port, image IDs, `test/.pod.env`.
  - `templates/pipeline.yml`: the pod-log step reads the pod name from the file.
  - SKILL.md: change "Traefik, the only entry point, on host port 8150", and note that tokens from the OIDC mock are requested with its in-pod `Host`.

  Then run `npx skills update -p` here.

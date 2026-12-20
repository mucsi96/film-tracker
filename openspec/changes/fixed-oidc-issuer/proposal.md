# Proposal

## Why

Since parallel-test-pods, `test/auth.ts` asks the mock OIDC provider for tokens through `node:http` with a
forged `Host: localhost:8153`. The mock runs in environment-only mode and takes the token issuer from the
request's `Host`, so on the host port Podman picks it would otherwise issue tokens the server rejects. That
change rejected giving the mock a fixed issuer, assuming it would mean changing the shared image. The image
the pod already runs (`mock-oidc-provider:15`) has that setting: with `FIXTURE_CONFIG_FILE`, it always
issues for the config's `issuer_url`, whatever the `Host`. daily-news uses it and needs no workaround.

## What Changes

- The pod's `mock-oidc` container loads a fixture config, `test/mock-oidc.json`, with
  `issuer_url: http://localhost:8153/default`. The config also registers the `film-tracker-e2e` client with
  its secret, the API audience and the roles of the mock's default user, `owner` (`readFilms`,
  `manageExtensionKeys`).
- `getAccessToken()` in `test/auth.ts` calls the mock with plain `fetch` on its published port and runs the
  flow fixture mode requires: PKCE (S256), `state`, `nonce`, the `openid offline_access` scope and the client
  secret. The `node:http` helper and the `Host` header go away.
- Tokens carry `sub: owner` instead of `test-user`. The server reads only the scope and roles, so nothing it
  does changes.
- The comments in `test/test-pod.yaml` and the `testing` skill stop describing the `Host` workaround and
  describe the fixed issuer.

## Capabilities

### New Capabilities

None. The change sets `skip_specs: true` because only the test harness changes.

### Modified Capabilities

None.

## Impact

- `test/test-pod.yaml` (fixture config mount and `FIXTURE_CONFIG_FILE`; `ROLES` and `AUD` stay in the
  mock's environment because the image requires them at startup, though tokens take both from the config), new `test/mock-oidc.json`, `test/auth.ts`.
- `.agents/skills/testing/SKILL.md` (the "Tokens keep the in-pod issuer" item and the `auth.ts` line).
- The `delivery` skill follow-up left by parallel-test-pods: instead of documenting the in-pod `Host`, it
  documents the fixture config (see tasks, "Workflow follow-up").
- No app, extension, server, script or CI changes. No new dependencies and no new image version.

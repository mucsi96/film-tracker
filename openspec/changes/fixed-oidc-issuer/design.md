# Design

## Context

`mock-oidc-provider` chooses a token's issuer in one place (`issuer()` in its `src/main.rs`). If a fixture
config is loaded, the issuer is the config's `issuer_url`. Otherwise it is `http://<Host>/<ISSUER_ID>`. The
film-tracker pod runs the mock without a config. The server requires the issuer
`http://localhost:8153/default` (`OIDC_ISSUER`) and reads discovery from the mock inside the pod, where
`Host` is already `localhost:8153`. Only the test helpers on the host reach the mock on another port.

Fixture mode is stricter than the environment-only mode:

- `/authorize` accepts only a registered `client_id` with its exact `redirect_uri`. It requires a non-empty
  S256 `code_challenge`, `nonce` and `state`, and a `scope` with `openid` and `offline_access`. The user is
  the fixture state's user, `owner` by default.
- `/token` requires the client's `client_secret`, the same `redirect_uri` and the PKCE verifier.
- Access tokens take `roles` from `clients.<id>.roles.<user>` and `aud` from `api_audience`. `scp`, `oid` and
  `name` still come from the environment (`SCP`, `OID`, `NAME`).
- It also enables the control endpoints `/test/mode`, `/test/reset` and `/test/stats`.

All of this was checked against `ghcr.io/mucsi96/mock-oidc-provider:15` on a random host port. Plain `fetch`
running the flow above got a token with `iss: http://localhost:8153/default`, `aud: mock-api-client-id`,
`scp: api-access` and `roles: [readFilms, manageExtensionKeys]`, and discovery named the same issuer.

## Goals / Non-Goals

**Goals:**
- Tokens from the mock carry the issuer the server expects, on any host port, with no help from the caller.
- `test/auth.ts` talks to the mock with `fetch`, like every other helper.

**Non-Goals:**
- Using the fixture control endpoints, for example a token without roles through `/test/mode`. The API
  tests' rejections use hand-made tokens today, and that stays as it is.
- Changing the server's `OIDC_ISSUER`, the mock's in-pod port or the image version.

## Decisions

### Fixture config instead of a forged `Host`

The fixed issuer belongs to the mock's configuration, next to the issuer the server is configured with, not
to a header each caller has to remember. With it, any client (Node `fetch`, curl, a future helper) gets a
valid token, and `auth.ts` loses its `node:http` code.

Alternative considered: keep the `Host` workaround. It works, but it is a trap for the next helper that
calls the mock with `fetch` (the risk parallel-test-pods recorded), and it needs `node:http` only because
`fetch` drops `Host`.

### A fixed, never-followed `redirect_uri`

Fixture mode only compares `redirect_uri` with the registered one. `getAccessToken()` reads the code from
the `Location` header with `redirect: "manual"` and never follows it. So the config registers a constant,
`http://localhost/test`, and the file needs no rendering per pod. daily-news templates it with the app's
port only because its value names the app.

### The default user `owner` holds the roles

Fixture mode always signs in its state's user, `owner` unless `/test/reset` names another one. The
config grants `owner` the same roles `ROLES` gives today, and `allowed_users` is `["owner"]`. The token's
`sub` becomes `owner`. Nothing in `server/src` or the tests reads `sub`.

### The config is a committed file mounted like the other pod files

`test/mock-oidc.json` sits next to `traefik.yaml` and `nginx.conf` and is mounted read-only through a
`hostPath` volume relative to the project root, as those are. The client secret is a test-only constant
(`film-tracker-e2e-secret`) and is not a credential.

## Risks / Trade-offs

- [A later mock image changes fixture-mode rules] → Dependabot bumps the image (`.github/dependabot.yml`), and
  CI's e2e suite fails at `getAccessToken()` with the mock's error before any test runs.
- [The control endpoints are reachable on the published port] → The port is bound to `127.0.0.1` only, and
  nothing calls them. `resetState` needs no reset of the mock, because the suite never changes its mode.
- [The fixture user name looks unlike the profile `signIn` fakes (`test-user@example.com`)] → The profile
  comes from the stubbed `/oauth2/userinfo`, not from the token, so the UI is unchanged.

# Tasks

## 1. Tokens without the Host workaround

- [x] 1.1 Add `test/mock-oidc.json` with `issuer_url: http://localhost:8153/default`, `access_token_ttl_secs: 3600` and the `film-tracker-e2e` client (secret `film-tracker-e2e-secret`, `redirect_uri: http://localhost/test`, `api_audience: mock-api-client-id`, `api_scope: null`, `allowed_users: ["owner"]`, roles `owner: [readFilms, manageExtensionKeys]`). In `test/test-pod.yaml`, mount it read-only into `mock-oidc` through a `hostPath` volume, set `FIXTURE_CONFIG_FILE`, keep `ROLES` and `AUD` (the image requires them at startup; tokens take roles and audience from the config) and rewrite its comment to name the fixed issuer. Rewrite `getAccessToken()` in `test/auth.ts` with `fetch` against `pod.oidcUrl`: authorize with PKCE (S256), `state`, `nonce` and `scope=openid offline_access` and `redirect: "manual"`, then redeem the code with the client secret and verifier. Remove `node:http`, `oidcHost` and the comment about `Host`. Replace the "Tokens keep the in-pod issuer" item in `.agents/skills/testing/SKILL.md` with the fixed issuer from `test/mock-oidc.json`. Verify: `grep -rnE "node:http|host:" test/auth.ts` finds nothing; `scripts/pod_up.sh` and `npm test` pass, the signed-in UI tests and every `*.api.test.ts` included; CI is green.

## Workflow follow-up

- Archive the change after its step is merged.
- In the `delivery` skill (mucsi96/delivery-skill), the parallel-test-pods follow-up would have noted that tokens are requested with the mock's in-pod `Host`. Note instead that the test pod's mock OIDC provider loads a fixture config with a fixed `issuer_url`, so helpers can call it on any host port. Then run `npx skills update -p` here.

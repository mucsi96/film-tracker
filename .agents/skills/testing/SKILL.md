---
name: testing
description: Film Tracker's testing strategy, based on the Testing Trophy. Behavior is tested e2e against the Podman test pod (`podman kube play`), with state reset before every test, and the only other tests are unit tests for complex utilities. Use before writing, reviewing or planning tests anywhere in the repo, whether React client, Chrome extension, Rust server or the suite in test/. Covers the e2e harness (Playwright Test for `ui` tests, Vitest in Node for `api` tests, fixtures for state reset and sign-in, Node helpers for database and mocks), state reset, arranging data through the database, mock control endpoints, table assertions, unit tests for complex utilities, and what not to test.
---

# Testing: the Testing Trophy

> "The more your tests resemble the way your software is used, the more confidence they can give you." (Kent C. Dodds)

Behavior is tested e2e against the **Podman test pod**. `podman kube play` starts it from
`test/test-pod.yaml` (`scripts/pod_up.sh`, see `delivery`). The pod runs the real server image,
PostgreSQL and the built client behind Traefik on `:8150`. Only systems we don't own are mocked:
OIDC, TMDB and RTL+. CI runs the same pod in its `test-e2e` job. `ui` tests run in Playwright Test,
and `api` tests run in Vitest in Node.

```
        _______________
       /               \
      |  e2e: test pod  |     every feature: through the real system (podman kube play)
      |                 |
       \_______________/
          \  unit   /         only complex utilities: client, extension and server
           \-------/
           [static]           always: TypeScript strict, ESLint, rustc, clippy, Diesel's typed schema
```

There are only two kinds of runtime tests. Every feature is tested through the pod, including its
error and empty states. Unit tests exist only for complex utilities. There are no component tests,
no MSW and no tests against a mounted server.

## Principles

1. **Test every feature e2e, from the user's side.** Assert on what a user or API caller can
   observe: text and roles on screen, URLs, HTTP status and JSON. If a refactor that keeps the
   behavior would break the test, the test is wrong.
2. **Every test starts from a clean, known state.** Reset before each test, then arrange only what
   that test needs. Tests never depend on each other or on their order.
3. **Mock only systems we don't own.** That means the OIDC provider and the external APIs, as
   containers in the pod. Never mock our server, our database, our own modules, React Query, the
   router or shadcn/ui, and don't use MSW.
4. **Don't test other people's code.** React, TanStack Query, Actix, Diesel and shadcn/ui are already
   tested. Test our use of them through behavior.
5. **Specs drive tests.** Each OpenSpec scenario (`#### Scenario:`) maps to at least one test with a
   recognizable name. A scenario with no test is a gap.
6. **Test first.** Use the `tdd` loop in vertical slices: one failing behavior test, then the minimal
   code to make it pass, then refactor. A compile error doesn't count as a red test.

## E2E suite (`test/`)

### Layout

```
test/
  playwright.config.ts   # `ui` tests: Chromium, one worker, baseURL http://localhost:8150
  vitest.config.ts       # `api` tests: Node, one file at a time
  fixtures.ts            # Playwright `test`: resets state before every test, signs the context in
  api-setup.ts           # Vitest beforeEach: resetState()
  db.ts                  # PostgreSQL and storage: resetState(), createFilm(), ...
  auth.ts                # real access token from the mock OIDC provider, signIn()/signOut()
  app.ts                 # tableData()
  tests/<feature>.ui.test.ts   # one file per feature or page
  tests/<feature>.api.test.ts  # API contract: status codes, validation, auth, JSON
  test-pod.yaml  traefik.yaml  traefik-routes.yaml  mock_<system>/
```

`npm test` runs `test:api` (`vitest run`), then `test:ui` (`playwright test`). Both share the pod's
database, so they never run at the same time.

### How it runs

- **One pod, one database, one test at a time.** Playwright runs with `workers: 1`, and Vitest with
  `fileParallelism: false`. Each test is short, and the reset makes every test independent, so it
  doesn't need parallelism.
- **Reset before every test.** `ui` tests import `test` and `expect` from `fixtures.ts`, whose auto
  fixture calls `resetState()`. `api` tests get the same call from `beforeEach` in `api-setup.ts`.
  `resetState()` truncates every table in the `film_tracker` schema except Diesel's migration table,
  empties the poster storage directory and calls `POST /reset` on every mock. Empty states then need
  no tricks.
- **Opening the app.** `ui` tests drive a real top-level page: `await page.goto("/films")`,
  `page.reload()`, and role-based locators on `page`. There is no iframe and no relaxed browser
  security, so CORS, cookies and storage behave as in production.
- **Node-side work is plain imports.** Tests run in Node, so they call `db.ts`, `auth.ts` and mock
  control helpers directly. SQL, tokens and secrets never reach the app's page.
- **Identity.** The `fixtures.ts` `context` fixture calls `signIn(context)`. It gets a real access
  token from the mock OIDC provider, adds it to every `/api/**` request with `context.route` and
  answers `/oauth2/userinfo`, standing in for the gateway. The server still verifies a real JWT.
  `signOut(context)` removes both. `api` tests send the token from `getAccessToken()` in the
  `authorization` header.
- **Ports.** Traefik on `:8150` is the only entry point to the app. PostgreSQL and each mock's
  control port are also published on the host, but only for the test helpers.
- **CI.** Playwright uses `retries: 2` and `forbidOnly` on CI; Vitest uses `retry: 2` and
  `allowOnly: false`. Playwright keeps a trace and a screenshot of each failed test in
  `test-results/` and writes an HTML report to `playwright-report/`. CI uploads both (`delivery`).
  Read the trace (`playwright-trace` skill) before you re-run anything.

### Writing tests

- **Arrange through the database.** Functions in `db.ts` such as `createFilm({...})` and
  `createExtensionKey(...)` insert exactly the rows a test needs. Use readable fixed values: no random data, no fixtures shared
  between tests.
- **Act through the UI** for `ui` tests, or through HTTP with the token header for `api` tests. Never
  call the API from a `ui` test to save clicks in the flow being tested.
- **Assert through the UI first.** When the outcome is persisted but not shown, such as stored
  sentences or a revoked key's hash, read it back with a `db.ts` function (`getFilmSentences(id)`)
  and compare plain objects with `toEqual`.
- **Tables:** `tableData(page.getByRole('table'))` returns one object per row, keyed by column header.
  Assert the whole table with `toEqual` instead of checking cells one by one.
- **External systems** are mock containers (`mock_tmdb/`, `mock_rtl/`). Each has `POST /reset` and
  control endpoints that switch it into a scenario, such as `POST /test-failure` or a slow answer.
  When the outgoing request itself is the behavior, the mock records requests, and a helper reads
  them back. Answers come from fixtures based on real responses.
- **Our own services** in the pod, such as NLP, are real. To test them being unavailable, pause the
  container in the test and resume it in `finally`.
- **Extension flows:** a fixture launches Chromium with `chromium.launchPersistentContext` and
  `--load-extension` for the unpacked extension, finds the extension id from its service worker, and
  routes `https://plus.rtl.de/**` to the RTL+ mock with `context.route`.
- **Locators:** role-based and accessible only, in the order `getByRole` > `getByLabel` >
  `getByPlaceholder` > `getByText` > `getByTestId`. No CSS or XPath locators. If no accessible query
  works, fix the markup's accessibility first.
- **Waits:** always Playwright's web-first assertions (`await expect(locator).toBeVisible()`,
  `toHaveText`, `toHaveValue`, `toHaveCount(0)`), which retry, or `expect.poll` for database state.
  Never sleep, and don't assert loading states, because they aren't reliable.
- **Style:** one test per behavior, named after what the user sees or does ("imports a key and shows
  it once"). No assertion messages.

```ts
// tests/film-list.ui.test.ts
import { tableData } from "../app.ts";
import { createFilm } from "../db.ts";
import { expect, test } from "../fixtures.ts";

test("filters the film list by genre", async ({ page }) => {
  await createFilm({ title: "Das Boot", year: 1981, genres: ["Drama"] });
  await createFilm({ title: "Toni Erdmann", year: 2016, genres: ["Komödie"] });

  await page.goto("/films");
  await page.getByRole("combobox", { name: "Genre" }).selectOption("Drama");

  await expect(page.getByRole("cell", { name: "Toni Erdmann" })).toHaveCount(0);
  expect(await tableData(page.getByRole("table"))).toEqual([
    { Title: "Das Boot", Year: "1981", Genres: "Drama" },
  ]);
});
```

```ts
// playwright.config.ts (essentials)
export default defineConfig({
  testDir: "tests",
  testMatch: "*.ui.test.ts",
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: "http://localhost:8150", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
```

```ts
// fixtures.ts
export const test = base.extend<{ resetState: void }>({
  resetState: [async ({}, use) => { await resetState(); await use(); }, { auto: true }],
  context: async ({ context }, use) => { await signIn(context); await use(context); },
});
```

`api` tests are plain Vitest tests in Node (`vitest.config.ts` with `environment: "node"`,
`fileParallelism: false` and `setupFiles: ["./api-setup.ts"]`). They call
`http://localhost:8150/api` with `fetch`.

## Unit tests (complex utilities only)

Write a unit test only for a complex utility: a pure function with enough logic that testing it
through the pod would need many slow cases or couldn't pin down its edges. Examples are the RTL+
parsers (JSON-LD, ISO 8601, TTML), cue de-duplication and ordering, sentence splitting and the TMDB
query plan.

- Client and extension: Vitest, a `*.test.ts` file next to the module. Code that needs DOM APIs,
  such as the parsers' `DOMParser`, runs in the `jsdom` environment. The `test` script is
  `vitest run`.
- Server: a `#[cfg(test)] mod tests` next to the code, with plain `#[test]`. `cargo test` needs no
  database or other running service.
- Use table-driven cases for edge inputs. Use fixtures trimmed from real data, kept in `fixtures/`
  next to the test.
- Don't unit test components, hooks, handlers, store functions, thin wrappers, constants or code that
  only wires things together. The e2e suite covers those.

## Static analysis (the base)

Static checks are the cheapest tests, so lean on them. Make invalid states unrepresentable with
discriminated unions and Rust enums. Use `strict` TypeScript and ESLint, `cargo clippy -D warnings`,
and Diesel queries type-checked against `schema.rs`. Don't write a runtime test for something the
type checker already rules out.

## Review checklist

- [ ] Every new feature and spec scenario has an e2e test through the pod, and no other test
      duplicates it.
- [ ] Unit tests exist only for complex utilities. There are no component tests and no tests
      against a mounted server.
- [ ] Each test arranges its own data after the reset and doesn't rely on another test.
- [ ] Nothing we own is mocked. External systems are mock containers with `/reset`, and there is no
      MSW.
- [ ] Locators are role-based. DOM assertions use Playwright's web-first `await expect(locator)...`,
      and tables are compared with `tableData` and `toEqual`.
- [ ] No sleeps, no loading-state assertions, no assertion messages and no snapshot tests (unless
      the output is a serialization).
- [ ] SQL and tokens live in the Node helpers (`db.ts`, `auth.ts`), never in the app's page.

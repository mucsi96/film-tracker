---
name: testing
description: Film Tracker's testing strategy, based on the Testing Trophy. Behavior is tested e2e against the Podman test pod (`podman kube play`), with state reset before every test, and the only other tests are unit tests for complex utilities. Use before writing, reviewing or planning tests anywhere in the repo, whether React client, Chrome extension, Rust server or the suite in test/. Covers the e2e harness (Playwright Test for `ui` tests, a few Vitest `api` tests only for what the UI can't reach, fixtures for state reset and sign-in, Node helpers for database and mocks), state reset, arranging data through the database, mock control endpoints, semantic locators and the markup they need, table assertions, unit tests for complex utilities, and what not to test.
---

# Testing: the Testing Trophy

> "The more your tests resemble the way your software is used, the more confidence they can give you." (Kent C. Dodds)

Behavior is tested e2e against the **Podman test pod**. `podman kube play` starts it from
`test/test-pod.yaml` (`scripts/pod_up.sh`, see `delivery`). The pod runs the real server and NLP
images, PostgreSQL and the built client behind Traefik. Each checkout (worktree) runs its own pod,
`film-tracker-test-<checkout>`, on host ports Podman picks, so checkouts and other apps' test pods run
side by side. `pod_up.sh` writes the pod's addresses to `test/.pod.env`, and the suite finds the pod
through `test/pod.ts`. Only systems we don't own are mocked:
OIDC, TMDB, RTL+, Learn Language and OpenAI. CI runs the same pod in its `test-e2e` job. `ui` tests run in Playwright Test,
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
4. **Don't test other people's code.** React, TanStack Query, Axum, Diesel and shadcn/ui are already
   tested. Test our use of them through behavior.
5. **Specs drive tests.** Each OpenSpec scenario (`#### Scenario:`) maps to at least one test with a
   recognizable name. A scenario with no test is a gap.
6. **Through the UI, not the API.** A behavior the SPA or the extension can show is tested in a `ui`
   test, never also in an `api` test. `api` tests are few, and cover only what no UI can reach (see
   "API tests" below).
7. **Semantic markup, semantic locators.** Tests find elements the way assistive technology does,
   by role and accessible name. The markup has to make that possible, so UI code follows the
   `accessibility` skill. When a test can't find something by role, fix the markup, not the test.
8. **Test first.** Use the `tdd` loop in vertical slices: one failing behavior test, then the minimal
   code to make it pass, then refactor. A compile error doesn't count as a red test.

## E2E suite (`test/`)

### Layout

```
test/
  playwright.config.ts   # `ui` tests: Chromium, one worker, baseURL pod.baseUrl
  vitest.config.ts       # `api` tests: Node, one file at a time
  fixtures.ts            # Playwright `test`: resets state before every test, signs the context in
  extension.ts           # Playwright `test` for extension flows: the built extension loaded, RTL+ routed to its mock
  api-setup.ts           # Vitest beforeEach: resetState()
  db.ts                  # PostgreSQL and storage: resetState(), createFilm(), ...
  auth.ts                # real access token from the mock OIDC provider, signIn()/signOut()
  app.ts                 # tableData()
  pod.ts                 # the pod's addresses from .pod.env (`pod.baseUrl`, `pod.dbPort`, ...), pausing a container
  rtl.ts                 # the RTL+ mock: its address for an RTL+ URL, reset, the requests it saw
  tmdb.ts                # the TMDB mock: reset, failing, answering late, a changed cast
  learn-language.ts      # the Learn Language mock: reset, known lemmas, failing, the last query it saw
  openai.ts              # the OpenAI mock: reset, the words of a sentence, failing, answering late, the requests it saw
  tests/<feature>.ui.test.ts   # one file per feature or page
  tests/<feature>.api.test.ts  # only what no UI can reach (see "API tests")
  test-pod.yaml  traefik.yaml  traefik-routes.yaml  mock_<system>/ (mock_rtl/, mock_tmdb/, mock_learn_language/, mock_openai/)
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
- **Ports and addresses.** `scripts/pod_up.sh` renders `test/test-pod.yaml` with this checkout's pod
  name into `test/.pod.yaml` (gitignored) and plays it with `--publish 127.0.0.1::<containerPort>`
  for Traefik (80), PostgreSQL (5432) and the mocks (8153, 8154, 8155, 8156, 8157). Podman picks a free host
  port for each, bound to `127.0.0.1` only; the yaml has no `hostPort`. Inside the pod every
  container keeps its fixed port. PostgreSQL and the mocks are published only for the test helpers.
  `pod_up.sh` reads the chosen ports with `podman port` and writes `test/.pod.env` (gitignored):
  `POD_NAME`, `BASE_URL` (Traefik, the only entry point to the app), `DB_PORT`, `OIDC_URL`,
  `RTL_URL`, `TMDB_URL`, `LEARN_LANGUAGE_URL` and `OPENAI_URL`. `test/pod.ts` reads the file and exports `pod.name`,
  `pod.baseUrl`, `pod.dbPort`, `pod.oidcUrl`, `pod.rtlUrl`, `pod.tmdbUrl`, `pod.learnLanguageUrl` and `pod.openaiUrl`. Every helper and test builds its URLs
  from these; never write a port or the pod name into test code. The addresses change on every
  `pod_up.sh`, which prints the app's URL. Without the file the suite fails with "Start the test
  pod with scripts/pod_up.sh". `scripts/pod_down.sh` takes down only this checkout's pod
  (`podman kube down test/.pod.yaml`) and deletes the file.
- **Tokens carry a fixed issuer.** The mock OIDC provider loads `test/mock-oidc.json`, whose
  `issuer_url` is `http://localhost:8153/default`, the only issuer the server accepts. It issues
  for that issuer on whatever host port Podman picks, so `getAccessToken()` calls it with plain
  `fetch` (authorization code flow with PKCE and the client secret from that file). Get tokens
  only through `auth.ts`.
- **CI.** Playwright uses `retries: 2` and `forbidOnly` on CI; Vitest uses `retry: 2` and
  `allowOnly: false`. Playwright keeps a trace and a screenshot of each failed test in
  `test-results/` and writes an HTML report to `playwright-report/`. CI uploads both (`delivery`).
  Read the trace (`playwright-trace` skill) before you re-run anything.

### Writing tests

- **Arrange through the database.** Functions in `db.ts` such as `createFilm({...})` and
  `createExtensionKey(...)` insert exactly the rows a test needs. Use readable fixed values: no random data, no fixtures shared
  between tests.
- **Act through the UI.** Never call the API from a `ui` test to save clicks in the flow being
  tested.
- **Assert through the UI first.** When the outcome is persisted but not shown, such as stored
  sentences or a revoked key's hash, read it back with a `db.ts` function (`getFilmSentences(id)`)
  and compare plain objects with `toEqual`.
- **Tables:** `tableData(page.getByRole('table'))` returns one object per row, keyed by column header
  (`listedTitles` returns only the Title column). It reads by role only: `columnheader`, `row` and
  `cell`. Assert the whole table with `await expect.poll(() => tableData(table)).toEqual([...])`,
  which retries until the list settles, instead of checking cells one by one or waiting for a cell
  to disappear first. A function polled this way must not throw, because `expect.poll` fails at once
  on an exception instead of retrying.
- **External systems** are mock containers (`mock_tmdb/`, `mock_rtl/`, `mock_learn_language/`, `mock_openai/`). Each has `POST /reset` and
  control endpoints that switch it into a scenario, such as `POST /test-failure` or a slow answer.
  When the outgoing request itself is the behavior, the mock records requests, and a helper reads
  them back. Answers are synthetic, written in the shape of real responses. Don't copy a third
  party's pages, subtitles or other content into the repo.
- **Our own services** in the pod, such as NLP, are real. To test them being unavailable, pause the
  container in the test and resume it in `finally`.
- **Extension flows:** extension tests import `test` and `expect` from `extension.ts`. Its fixture
  launches Chromium with `chromium.launchPersistentContext` and `--load-extension` for the built
  extension (`extension/dist`), finds the extension from its service worker, and routes
  `https://plus.rtl.de/**` to the RTL+ mock with `context.route`. Playwright cannot click the
  browser's own UI, so the fixture stands in for two clicks and nothing else. It loads a copy whose
  manifest already grants the host access the toolbar click (`activeTab`) and the options page's
  permission prompt would give. `extension.clickAction(page)` fires `chrome.action.onClicked` with
  that tab, as a click does. Configure the extension through its options page, like the owner. The
  gateway stand-in in `signIn` leaves `POST` and `GET /api/extension/films` alone, as the gateway
  does, so the extension's own key reaches the server. Playwright turns the browser's HTTP cache off
  in a context with routes, so a test about caching imports `testWithHttpCache` instead: it has no
  routes, reaches the mock through a local HTTPS server and is not signed in to the app.
- **Locators:** follow the `playwright-core` skill's `locator-strategy.md` (decision flowchart) and
  `locators.md`. In short: `getByRole` with the accessible `name` for everything with a role
  (buttons, links, headings, form fields, rows, cells, images, dialogs, options), then `getByLabel`,
  then `getByText` for plain text that has no role (`{ exact: true }` for short text), and
  `getByPlaceholder` only as a yellow flag. Scope by chaining from a parent role, such as
  `page.getByRole('row', { name: /Dune/ }).getByRole('img', { name: 'No poster' })`. No
  `getByTestId`, CSS or XPath: if no role-based query works, fix the markup (`accessibility`).
  Keep a page's repeated locators as small named functions in the test file
  (`const searchBox = (page) => page.getByRole('searchbox', { name: 'Search' })`), not page objects.
- **Waits:** always Playwright's web-first assertions (`await expect(locator).toBeVisible()`,
  `toHaveText`, `toHaveValue`, `toHaveCount(0)`), which retry, or `expect.poll` for table reads and
  database state.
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

  await expect
    .poll(() => tableData(page.getByRole("table")))
    .toEqual([{ Title: "Das Boot", Year: "1981", Genres: "Drama" }]);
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
  use: { baseURL: pod.baseUrl, trace: "retain-on-failure", screenshot: "only-on-failure" },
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

### API tests

`api` tests are plain Vitest tests in Node (`vitest.config.ts` with `environment: "node"`,
`fileParallelism: false` and `setupFiles: ["./api-setup.ts"]`). They call
`${pod.baseUrl}/api` with `fetch`. Expect only a handful per feature. Write one only when no
UI can show the behavior:

- **The server's own security checks.** `ui` tests stand in for the gateway with a valid token, so
  rejections of a missing, malformed, tampered or wrongly signed token, a missing role, an extension
  key on an owner endpoint, or a cross-site request (sent with `Sec-Fetch-Site: cross-site`) can only be
  tested here.
- **What a response must not contain**, such as subtitle sentences in the film list.
- **HTTP details the UI hides**, such as caching headers or a body size limit.
- **Requests no UI can send**, such as invalid capture payloads the extension would never build.

Ordering, search, filters, validation messages, empty states and everything else a user sees are
`ui` tests. When a later step adds the UI for a behavior first tested through the API, move the test
to the UI in that step.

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
- What only the real language model decides, the dictionary form of a word, is checked by one Rust test
  marked `#[ignore]`, run by hand before the prompt or the model changes (see the README). It never runs in CI.
- Use table-driven cases for edge inputs. Write test data by hand in the shape of the real data,
  in the test file or in `fixtures/` next to it. Don't commit content copied from a third party,
  such as RTL+ pages or subtitles.
- Don't unit test components, hooks, handlers, store functions, thin wrappers, constants or code that
  only wires things together. The e2e suite covers those.
- Don't test the server's router in process (`tower::ServiceExt::oneshot`, `Router::into_service`)
  even though the installed `axum`, `rust-axum` and `rust-testing` skills suggest it. Routing,
  middleware, extractors and error mapping are tested e2e against the pod, where the real image,
  gateway stand-in and database run.

## Static analysis (the base)

Static checks are the cheapest tests, so lean on them. Make invalid states unrepresentable with
discriminated unions and Rust enums. Use `strict` TypeScript and ESLint, `cargo clippy -D warnings`,
and Diesel queries type-checked against `schema.rs`. Don't write a runtime test for something the
type checker already rules out.

## Review checklist

- [ ] Every new feature and spec scenario has an e2e test through the pod, and no other test
      duplicates it.
- [ ] `api` tests cover only what no UI can reach. Nothing an `api` test checks is visible in the
      SPA or the extension.
- [ ] Unit tests exist only for complex utilities. There are no component tests and no tests
      against a mounted server.
- [ ] Each test arranges its own data after the reset and doesn't rely on another test.
- [ ] Nothing we own is mocked. External systems are mock containers with `/reset`, and there is no
      MSW.
- [ ] Locators are role-based with accessible names (`playwright-core` locator strategy). No test
      IDs, CSS or XPath; missing roles or names were fixed in the markup (`accessibility`).
- [ ] DOM assertions use Playwright's web-first `await expect(locator)...`, and tables are compared
      with `expect.poll(() => tableData(...)).toEqual(...)`.
- [ ] No sleeps, no loading-state assertions, no assertion messages and no snapshot tests (unless
      the output is a serialization).
- [ ] SQL and tokens live in the Node helpers (`db.ts`, `auth.ts`), never in the app's page.

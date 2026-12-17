---
name: testing
description: Film Tracker's testing strategy, based on the Testing Trophy and modelled on the learn-language e2e suite. Behavior is tested e2e against the Podman test pod (`podman kube play`), with state reset before every test, and the only other tests are unit tests for complex utilities. Use before writing, reviewing or planning tests anywhere in the repo, whether React client, Chrome extension, Rust server or the suite in test/. Covers the e2e harness (Vitest Browser Mode with the Playwright provider, `openApp` iframe, browser commands for database, sign-in and mocks), state reset, arranging data through the database, mock control endpoints, table assertions, unit tests for complex utilities, and what not to test.
---

# Testing: the Testing Trophy

> "The more your tests resemble the way your software is used, the more confidence they can give you." (Kent C. Dodds)

Behavior is tested e2e against the **Podman test pod**. `podman kube play` starts it from
`test/test-pod.yaml` (`scripts/pod_up.sh`, see `delivery`). The pod runs the real server image,
PostgreSQL and the built client behind Traefik on `:8150`. Only systems we don't own are mocked:
OIDC, TMDB and RTL+. CI runs the same pod in its `test-e2e` job. This is the approach of the
learn-language suite, ported to Vitest Browser Mode.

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
  vitest.config.ts       # projects `ui` and `api`, run one file at a time
  setup.ts               # beforeEach: commands.resetState(), then commands.signIn()
  commands.ts            # browser commands, run in Node: database, sign-in, mocks
  app.ts                 # openApp(), tableData(), command types
  auth.ts                # real access token from the mock OIDC provider
  tests/<feature>.ui.test.ts   # one file per feature or page
  tests/<feature>.api.test.ts  # API contract: status codes, validation, auth, JSON
  test-pod.yaml  traefik.yaml  traefik-routes.yaml  mock_<system>/
```

### How it runs

- **One pod, one database, one file at a time** (`fileParallelism: false`). Each test is short, and
  the reset makes every test independent, so it doesn't need parallelism.
- **Reset before every test.** `resetState` is a browser command called from `beforeEach` in
  `setup.ts`. It truncates every table in the `film_tracker` schema except Diesel's migration table,
  empties the poster storage directory and calls `POST /reset` on every mock. Empty states then need
  no tricks.
- **Opening the app.** Vitest runs the test inside the browser, so the app can't replace the test
  page. `openApp(path)` loads `http://localhost:8150<path>` into a full-size iframe and returns
  `page.frameLocator(...)`. Query and act through it with `app.getByRole(...)` and
  `await expect.element(...)`. The `ui` project's Chromium runs with `--disable-web-security`, so
  Vitest can read the cross-origin iframe. Use that flag only in this test browser.
- **Node-side work goes in browser commands** (`commands.ts`, registered in `browser.commands`,
  called with `commands` from `vitest/browser`). That covers database access with `pg`, tokens from
  the mock OIDC provider, Playwright routes on the browser context, loading the extension, and mock
  control. SQL, tokens and secrets never reach the browser bundle. Don't use the command context's
  `page` to navigate, because that page runs Vitest itself.
- **Identity.** The `signIn` command gets a real access token from the mock OIDC provider. It adds the
  token to every `/api/**` request and answers `/oauth2/userinfo`, standing in for the gateway. The
  server still verifies a real JWT. `signOut` removes both.
- **Ports.** Traefik on `:8150` is the only entry point to the app. PostgreSQL and each mock's
  control port are also published on the host, but only for the test commands.
- **CI.** `retry: 2` and `allowOnly: false` on CI. Traces are kept on failure
  (`trace: { mode: 'retain-on-failure' }`), and CI uploads them (`delivery`). Read them before you
  re-run anything.

### Writing tests

- **Arrange through the database.** Commands such as `createFilm({...})` and `createExtensionKey(...)`
  insert exactly the rows a test needs. Use readable fixed values: no random data, no fixtures shared
  between tests.
- **Act through the UI** for `ui` tests, or through HTTP with the token header for `api` tests. Never
  call the API from a `ui` test to save clicks in the flow being tested.
- **Assert through the UI first.** When the outcome is persisted but not shown, such as stored
  sentences or a revoked key's hash, read it back with a database command (`getFilmSentences(id)`)
  and compare plain objects with `toEqual`.
- **Tables:** `tableData(app.getByRole('table'))` returns one object per row, keyed by column header.
  Assert the whole table with `toEqual` instead of checking cells one by one.
- **External systems** are mock containers (`mock_tmdb/`, `mock_rtl/`). Each has `POST /reset` and
  control endpoints that switch it into a scenario, such as `POST /test-failure` or a slow answer.
  When the outgoing request itself is the behavior, the mock records requests, and a command reads
  them back. Answers come from fixtures based on real responses.
- **Our own services** in the pod, such as NLP, are real. To test them being unavailable, pause the
  container in the test and resume it in `finally`.
- **Extension flows:** a command loads the unpacked extension and routes `https://plus.rtl.de/**` to
  the RTL+ mock with `context.route`.
- **Locators:** role-based and accessible only, in the order `getByRole` > `getByLabelText` >
  `getByPlaceholder` > `getByText` > `getByTestId`. No CSS or XPath locators. If no accessible query
  works, fix the markup's accessibility first.
- **Waits:** always `await expect.element(...)`, which retries, or `expect.poll` for database state.
  Never sleep, and don't assert loading states, because they aren't reliable.
- **Style:** one test per behavior, named after what the user sees or does ("imports a key and shows
  it once"). No assertion messages.

```ts
// tests/film-list.ui.test.ts
test("filters the film list by genre", async () => {
  await commands.createFilm({ title: "Das Boot", year: 1981, genres: ["Drama"] });
  await commands.createFilm({ title: "Toni Erdmann", year: 2016, genres: ["Komödie"] });

  const app = await openApp("/films");
  await userEvent.selectOptions(app.getByRole("combobox", { name: "Genre" }), "Drama");

  expect(await tableData(app.getByRole("table"))).toEqual([
    { Title: "Das Boot", Year: "1981", Genres: "Drama" },
  ]);
  await expect.element(app.getByRole("combobox", { name: "Genre" })).toHaveValue("Drama");
});
```

```ts
// vitest.config.ts (essentials)
export default defineConfig({
  test: {
    fileParallelism: false,
    retry: process.env.CI ? 2 : 0,
    allowOnly: !process.env.CI,
    projects: [
      { extends: true, test: { name: "api", include: ["tests/**/*.api.test.ts"], environment: "node" } },
      {
        extends: true,
        test: {
          name: "ui",
          include: ["tests/**/*.ui.test.ts"],
          setupFiles: ["./setup.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ launchOptions: { args: ["--disable-web-security"] } }),
            instances: [{ browser: "chromium" }],
            commands,
            trace: { mode: "retain-on-failure", tracesDir: "test-results/traces" },
          },
        },
      },
    ],
  },
});
```

The `api` project resets state in its own `beforeEach` by importing the same Node functions that
the commands wrap.

## Unit tests (complex utilities only)

Write a unit test only for a complex utility: a pure function with enough logic that testing it
through the pod would need many slow cases or couldn't pin down its edges. Examples are the RTL+
parsers (JSON-LD, ISO 8601, TTML), cue de-duplication and ordering, sentence splitting and the TMDB
query plan.

- Client and extension: Vitest, a `*.test.ts` file next to the module, run in Browser Mode with the
  Playwright provider, so parsers use the real `DOMParser`. The `test` script is `vitest run`.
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
- [ ] Locators are role-based. DOM assertions use `await expect.element(...)`, and tables are
      compared with `tableData` and `toEqual`.
- [ ] No sleeps, no loading-state assertions, no assertion messages and no snapshot tests (unless
      the output is a serialization).
- [ ] SQL, tokens and Playwright-only calls live in browser commands, never in the browser bundle.

---
name: testing
description: Film Tracker's testing strategy, based on the Testing Trophy, where most tests are e2e tests against the Podman test pod (`podman kube play`). Use before writing, reviewing or planning tests anywhere in the repo, whether React client, Chrome extension, Rust server or the suite in test/. Covers which layer a test belongs to, e2e tests through the pod, Vitest Browser Mode with the Playwright provider (never jsdom), locators and `expect.element`, the few component tests with MSW, unit tests for pure functions, and what not to test. `vitest-testing` covers Vitest runner mechanics, `rust-testing` covers Rust test mechanics, and `tdd` covers the red-green-refactor loop.
---

# Testing: the Testing Trophy

> "The more your tests resemble the way your software is used, the more confidence they can give you." (Kent C. Dodds)

The Trophy puts most of the effort into the layer that gives the most confidence per test while
staying fast and deterministic. Here, that layer is the **e2e suite against the Podman test pod**.
The pod is started with `podman kube play` from `test/test-pod.yaml` (`scripts/pod_up.sh`, see
`delivery`). It runs the real server image, PostgreSQL and the built client behind Traefik on
`:8150`. Only systems we don't own are mocked: OIDC, TMDB and RTL+. CI runs the same pod in its
`test-e2e` job.

```
        _______________
       /               \
      |  e2e: test pod  |     most: behavior through the real system (podman kube play)
      |                 |
       \_______________/
         \ component /        few: client or extension states the pod can't produce cheaply (MSW)
          \---------/
          /  unit   \         some: pure functions with real logic (the functional core)
         /-----------\
           [static]           always: TypeScript strict, ESLint, rustc, clippy, Diesel's typed schema
```

When a behavior can be tested through the pod, test it there. Go down a layer only when the pod
can't reach the behavior, or makes it slow or flaky.

## Principles

1. **Test behavior, not implementation.** Assert on what a user or API caller can observe: rendered
   text and roles, URLs, HTTP status and JSON, data that other screens or endpoints show. If a
   refactor that keeps the behavior would break the test, the test is wrong.
2. **Fewer, longer tests.** One test walks a whole user flow (capture, open the list, filter, open
   the film) instead of five tests that each check one step. Don't write two tests that check the
   same behavior from two angles.
3. **Mock only systems we don't own.** In the pod, those are the OIDC provider and the external APIs.
   Never mock our server, our database, our own modules, React Query, the router or shadcn/ui.
4. **Don't test other people's code.** React, TanStack Query, Actix, Diesel and shadcn/ui are already
   tested. Test our use of them through behavior.
5. **Specs drive tests.** Each OpenSpec scenario (`#### Scenario:`) maps to at least one test with a
   recognizable name. A scenario with no test is a gap.
6. **Test first.** Use the `tdd` loop in vertical slices: one failing behavior test, then the minimal
   code to make it pass, then refactor. A compile error doesn't count as a red test.

## E2E tests against the test pod (the bulk)

The suite lives in `test/`. Start the pod with `scripts/pod_up.sh`, which builds the images and the
client, then runs `podman kube play` and waits for every container's probe. Stop it with
`scripts/pod_down.sh`. Use `SKIP_BUILD=1` to reuse the images you already built.

- **UI flows** run in Vitest Browser Mode with the Playwright provider, against the app at
  `http://localhost:8150`. Drive them like a user, with accessible locators and `userEvent`, and
  assert with `await expect.element(...)`.
- **API behavior** that the UI doesn't show, such as status codes, validation errors, auth
  rejections and JSON contracts, goes in a Vitest project in `test/` that runs in Node and calls
  `http://localhost:8150/api` with `fetch`. It doesn't need a DOM, so it isn't a jsdom exception.
- **Extension flows** load the unpacked extension and route `https://plus.rtl.de/**` to the RTL+
  mock with `context.route`. Do that Playwright-only work in Vitest browser custom commands, which
  get the Playwright `page` and `context`. Keep test bodies to locators and `expect.element`.
- **Identity** comes from the mock OIDC provider and the mocked gateway headers (`delivery`). Tests
  never bypass the server's JWT checks.
- **Data isolation:** each test creates its own data with unique values, so tests don't depend on
  order or on each other and nothing needs cleaning up. Never reset or reseed the database between
  tests.
- **Persistence** is checked by reading data back through the UI or the API, not with SQL.
- **Waits:** never sleep. Rely on `expect.element` retries, or `expect.poll` for API state.
- On failure, CI keeps the traces and screenshots (`delivery`). Read them before you re-run anything.

```ts
test("a captured film shows up in the list with its genres", async () => {
  const title = `Test film ${crypto.randomUUID()}`;
  await captureFilm({ title, genres: ["Drama"] }); // custom command: drives the extension against the RTL+ mock

  await openApp("/films");
  await userEvent.fill(page.getByRole("searchbox", { name: "Search" }), title);

  await expect.element(page.getByRole("link", { name: title })).toBeVisible();
  await expect.element(page.getByText("Drama")).toBeVisible();
});
```

`captureFilm` and `openApp` stand for the suite's own helpers. Keep them few and shared in `test/`.

## Component tests (few)

Some client or extension states are hard to produce through the pod. Examples are a server error, a
slow response with its loading state, or a timeout. Only for those, render the real page or feature
in Vitest Browser Mode with the Playwright provider and mock the network with MSW (`setupWorker`
from `msw/browser`).

- Never use jsdom or happy-dom. If something works in a DOM shim but not in the browser, the browser
  is right.
- Render with `vitest-browser-react` through one shared `renderApp(url)` helper with the real
  providers. It uses a fresh `QueryClient` per test (`retry: false`) and the router at the given URL.
- Take MSW response bodies from the server's real JSON contract. Override the defaults per test with
  `worker.use(...)`.
- Fake timers only when time is the behavior, and restore them in the same test.
- If the pod could produce the state with reasonable effort, write an e2e test instead.

## Unit tests (some)

Unit tests are for pure functions with real logic, such as parsers (RTL+ JSON-LD, ISO 8601, TTML),
formatting, search and filter rules, and the domain rules in the server.

- Rust: a `#[cfg(test)] mod tests` next to the code, with plain `#[test]`. `cargo test` runs only
  these, and it needs no database or other running service.
- TypeScript: a `*.test.ts` file next to the module, run in Browser Mode, so parsers use the real
  `DOMParser`.
- Use table-driven cases for edge inputs. Use fixtures trimmed from real data, kept in `fixtures/`
  next to the test.
- Don't unit test thin wrappers, constants, type-only files or code that only wires things together.
  The e2e suite covers those.

## Static analysis (the base)

Static checks are the cheapest tests, so lean on them. Make invalid states unrepresentable with
discriminated unions and Rust enums. Use `strict` TypeScript and ESLint, `cargo clippy -D warnings`,
and Diesel queries type-checked against `schema.rs`. Don't write a runtime test for something the
type checker already rules out.

## Vitest setup

Every browser test, whether e2e or component, uses Vitest Browser Mode with the Playwright
provider:

```ts
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";

export default defineConfig({
  test: {
    restoreMocks: true,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
});
```

- The `test` script is `vitest run`. Bare `vitest` starts watch mode and never exits.
- Import `page` and `userEvent` from `vitest/browser`. Don't mix in `@testing-library/react` or
  `fireEvent`.
- Query in this order: `getByRole` > `getByLabelText` > `getByPlaceholder` > `getByText` > `getByTestId`.
  If no accessible query works, fix the markup's accessibility before adding a `data-testid`.

## Review checklist

- [ ] Each new behavior or spec scenario has a test, through the pod unless the pod can't reach it,
      and no other test duplicates it.
- [ ] Tests assert on what users or callers observe. No assertions on internal state, call counts
      (unless the count is the contract) or private functions.
- [ ] Nothing we own is mocked. Only OIDC and the external APIs are mocked in the pod, and MSW
      appears only in component tests.
- [ ] Every DOM assertion uses `await expect.element(...)` with accessible locators.
- [ ] Each test creates its own unique data. There are no sleeps and no database resets.
- [ ] No jsdom or happy-dom, and no snapshot tests (unless the output is a serialization).
- [ ] Test names describe behavior ("shows an empty state when no film matches"), not code
      ("calls setFilter").

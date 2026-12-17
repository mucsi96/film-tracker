---
name: testing
description: Film Tracker's testing strategy, based on the Testing Trophy. Behavior is tested e2e against the Podman test pod (`podman kube play`), and the only other tests are unit tests for complex utilities. Use before writing, reviewing or planning tests anywhere in the repo, whether React client, Chrome extension, Rust server or the suite in test/. Covers which layer a test belongs to, e2e tests through the pod, Vitest Browser Mode with the Playwright provider (never jsdom), locators and `expect.element`, unit tests for complex utilities, and what not to test. `vitest-testing` covers Vitest runner mechanics, `rust-testing` covers Rust test mechanics, and `tdd` covers the red-green-refactor loop.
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
      |  e2e: test pod  |     all behavior: through the real system (podman kube play)
      |                 |
       \_______________/
          \  unit   /         only complex utilities: client, extension and server
           \-------/
           [static]           always: TypeScript strict, ESLint, rustc, clippy, Diesel's typed schema
```

There are only two kinds of runtime tests. Every behavior, including error, empty and loading
states, is tested through the pod. Unit tests exist only for complex utilities. There are no
component tests, no MSW and no tests against a mounted server.

## Principles

1. **Test behavior, not implementation.** Assert on what a user or API caller can observe: rendered
   text and roles, URLs, HTTP status and JSON, data that other screens or endpoints show. If a
   refactor that keeps the behavior would break the test, the test is wrong.
2. **Fewer, longer tests.** One test walks a whole user flow (capture, open the list, filter, open
   the film) instead of five tests that each check one step. Don't write two tests that check the
   same behavior from two angles.
3. **Mock only systems we don't own.** In the pod, those are the OIDC provider and the external APIs.
   Never mock our server, our database, our own modules, React Query, the router or shadcn/ui, and
   don't use MSW.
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
- **Error and edge states** are produced through the pod, too: invalid input, a missing or revoked
  key, an empty list, or a mock of an external system set up to fail, time out or return nothing.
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

## Unit tests (complex utilities only)

Write a unit test only for a complex utility: a pure function with enough logic that testing it
through the pod would need many slow cases or couldn't pin down its edges. Examples are the RTL+
parsers (JSON-LD, ISO 8601, TTML), cue de-duplication and ordering, the sentence-to-row mapping
and the TMDB query plan.

- Client and extension: Vitest, a `*.test.ts` file next to the module, run in Browser Mode so
  parsers use the real `DOMParser`.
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

## Vitest setup

Every browser test, whether e2e or unit, uses Vitest Browser Mode with the Playwright provider:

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

- [ ] Each new behavior or spec scenario has an e2e test through the pod, and no other test
      duplicates it.
- [ ] Unit tests exist only for complex utilities. There are no component tests and no tests
      against a mounted server.
- [ ] Tests assert on what users or callers observe. No assertions on internal state, call counts
      (unless the count is the contract) or private functions.
- [ ] Nothing we own is mocked. Only OIDC and the external APIs are mocked in the pod, and there is
      no MSW.
- [ ] Every DOM assertion uses `await expect.element(...)` with accessible locators.
- [ ] Each test creates its own unique data. There are no sleeps and no database resets.
- [ ] No jsdom or happy-dom, and no snapshot tests (unless the output is a serialization).
- [ ] Test names describe behavior ("shows an empty state when no film matches"), not code
      ("calls setFilter").

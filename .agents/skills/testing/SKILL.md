---
name: testing
description: Film Tracker's testing strategy, based on the Testing Trophy. Use before writing, reviewing or planning tests anywhere in the repo, whether React client, Chrome extension, Rust server or the e2e suite in test/. Covers which layer a test belongs to, Vitest Browser Mode with the Playwright provider (never jsdom), vitest-browser-react, locators and `expect.element`, MSW at the network boundary, server integration tests over HTTP against the Podman test pod, and what not to test. `vitest-testing` covers Vitest runner mechanics, `rust-testing` covers async Rust test mechanics, and `tdd` covers the red-green-refactor loop.
---

# Testing: the Testing Trophy

> "The more your tests resemble the way your software is used, the more confidence they can give you." (Kent C. Dodds)

Invest in each layer of the Trophy in proportion to its size:

```
        ___________
       /    e2e    \        few: one per critical user journey, whole system in the Podman pod
      /-------------\
     |               |
     |  integration  |      most: a page, feature or route through its real public interface
     |               |
      \-------------/
       \   unit    /        some: pure functions with real logic (the functional core)
        \---------/
         [static]           always: TypeScript strict, ESLint, rustc, clippy, Diesel's typed schema
```

When a test could go in more than one layer, choose the highest one that is still fast and
deterministic. Usually that's integration.

## Principles

1. **Test behavior, not implementation.** Assert on what a user or API caller can observe: rendered
   text and roles, URLs, HTTP status and JSON, rows that other endpoints can read. If a refactor that
   keeps the behavior would break the test, the test is wrong.
2. **Fewer, longer tests.** One test walks a whole user flow (type, filter, open, act, see the result)
   instead of five tests that each check one step. Don't write two tests that check the same behavior
   from two angles.
3. **Mock only at system boundaries.** That means the network to other systems, time and randomness,
   and browser APIs the test can't drive (`alert`, `confirm`, `prompt`). Never `vi.mock` our own
   modules. Never mock PostgreSQL, React Query, the router or shadcn/ui.
4. **Don't test other people's code.** React, TanStack Query, Actix, Diesel and shadcn/ui are already
   tested. Test our use of them through behavior.
5. **Specs drive tests.** Each OpenSpec scenario (`#### Scenario:`) maps to at least one test with a
   recognizable name. A scenario with no test is a gap.
6. **Test first.** Use the `tdd` loop in vertical slices: one failing behavior test, then the minimal
   code to make it pass, then refactor. A compile error doesn't count as a red test.

## Static analysis (the base)

Static checks are the cheapest tests, so lean on them. Make invalid states unrepresentable with
discriminated unions and Rust enums. Use `strict` TypeScript and ESLint, `cargo clippy -D warnings`,
and Diesel queries type-checked against `schema.rs`. Don't write a runtime test for something the type checker
already rules out.

## Unit tests

Unit tests are for pure functions with real logic, such as parsers (RTL+ JSON-LD, ISO 8601, TTML),
formatting, search and filter rules, and the domain rules in the server.

- Rust: a `#[cfg(test)] mod tests` next to the code, with plain `#[test]`.
- TypeScript: a `*.test.ts` file next to the module, run in Browser Mode like everything else, so
  parsers use the real `DOMParser`.
- Use table-driven cases for edge inputs. Use fixtures trimmed from real data, kept in `fixtures/`
  next to the test.
- Don't unit test thin wrappers, constants, type-only files or code that only wires things together.
  Integration tests cover those.

## Integration tests (the bulk)

### Client and extension: Vitest Browser Mode + Playwright

All frontend tests run in a real Chromium through Vitest Browser Mode with the Playwright provider.
Never use jsdom or happy-dom. If something works in a DOM shim but not in the browser, the browser is
right.

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";

export default defineConfig({
  plugins: [react()],
  test: {
    setupFiles: ["./src/test/setup.ts"], // starts the MSW worker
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
- Render with `vitest-browser-react`. `render` is async and returns locators. Import `page` and
  `userEvent` from `vitest/browser`. Don't mix in `@testing-library/react` or `fireEvent`.
- Always `await expect.element(locator)`. It retries until it passes. A plain `expect` on the DOM
  checks only once and makes tests flaky.
- Query in this order: `getByRole` > `getByLabelText` > `getByPlaceholder` > `getByText` > `getByTestId`.
  If no accessible query works, fix the markup's accessibility before adding a `data-testid`.
- Render the real page or feature with its real providers, through one shared `renderApp(url)`
  helper. It wraps the tree in a fresh `QueryClient` per test (`retry: false`) and the router, and
  starts at a given URL. Don't add a provider a test doesn't need.
- Mock the **network**, not the code. Use MSW (`setupWorker` from `msw/browser`). Set default handlers
  in the setup file, and override them per test with `worker.use(...)` for empty, error and slow
  responses. Take response bodies from the server's real JSON contract.
- Fake timers only when time is the behavior, such as a copy-once dialog that times out. Restore them
  in the same test.
- In the extension, `chrome.*` is a system boundary. Pass it in at the edge (functional core,
  imperative shell) so most extension code is pure and tested as above. The real `chrome.*` wiring
  is covered by e2e.

```tsx
test("filters the film list by genre", async () => {
  const screen = await renderApp("/films");

  await userEvent.selectOptions(screen.getByRole("combobox", { name: "Genre" }), "Drama");

  await expect.element(screen.getByRole("link", { name: /Das Boot/ })).toBeVisible();
  await expect.element(screen.getByRole("link", { name: /Toni Erdmann/ })).not.toBeInTheDocument();
});
```

### Server: HTTP tests against the Podman test pod

Server integration tests run against the Podman test pod from the `delivery` skill
(`scripts/pod_up.sh`). It runs the real server image, PostgreSQL and the mocks behind Traefik on
`:8150`, and CI runs the same pod in its `test-e2e` job.

- The tests live in `test/`, in a Vitest project that runs in Node, next to the browser project for
  e2e. They don't need a DOM, so this isn't a jsdom exception. They call `http://localhost:8150/api`
  with `fetch` and a token from the mock OIDC provider.
- Assert on the status and the JSON body. Check persistence by reading it back through the API, not
  with SQL.
- Each test creates its own data with unique values, so tests don't depend on order or on each other.
- Never replace PostgreSQL with SQLite, an in-memory store or a mocked trait. `cargo test` runs only
  unit tests and needs no running service.

## End-to-end tests (the tip)

The `test/` suite is defined by the `delivery` skill. Its e2e project also runs in Vitest Browser Mode with the
Playwright provider, against the whole Podman pod: Traefik on `:8150`, the server image, PostgreSQL,
the built client, and mocks for OIDC and the external APIs.

- Write one test per critical journey from the specs, such as capturing a film with the extension
  and then seeing it in the SPA, or creating, using and revoking an extension key. Don't repeat edge
  cases that integration tests already cover.
- Do Playwright-only work (loading the unpacked extension, `context.route` to the RTL+ mock) in Vitest
  browser custom commands, which get the Playwright `page` and `context`. Keep the test bodies to
  locators and `expect.element`.
- Each test creates its own data with unique names, so tests don't depend on order or on each other.
- On failure, CI keeps the traces and screenshots (`delivery`). Read them before you re-run anything.

## Review checklist

- [ ] Each new behavior or spec scenario has a test at the highest fast layer, and nothing duplicates it.
- [ ] Tests assert on what users or callers observe. No assertions on internal state, call counts
      (unless the count is the contract) or private functions.
- [ ] No `vi.mock` of our own modules. Network mocks go through MSW, and server tests use the pod's real database.
- [ ] Every DOM assertion uses `await expect.element(...)` with accessible locators.
- [ ] No jsdom or happy-dom, no snapshot tests (unless the output is a serialization), and no sleeps.
- [ ] Test names describe behavior ("shows an empty state when no film matches"), not code
      ("calls setFilter").

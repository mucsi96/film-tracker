// Browser commands: Node-side work the `ui` tests call through `commands`
// from `vitest/browser`. SQL and tokens stay here, out of the browser bundle.
import type { BrowserCommand } from "vitest/node";
import { getAccessToken } from "./auth.ts";
import { createFilm, createGenre, resetState, type FilmFixture } from "./db.ts";

const apiRoutes = "**/api/**";
const userInfoRoute = "**/oauth2/userinfo";

/** Stands in for the gateway: adds a real token to every API request and answers the profile. */
const signIn: BrowserCommand<[]> = async ({ context }) => {
  const token = await getAccessToken();
  await context.route(apiRoutes, (route) =>
    route.continue({
      headers: { ...route.request().headers(), authorization: `Bearer ${token}` },
    }),
  );
  await context.route(userInfoRoute, (route) =>
    route.fulfill({
      json: { email: "test-user@example.com", additionalClaims: { name: "Test User" } },
    }),
  );
};

const signOut: BrowserCommand<[]> = async ({ context }) => {
  await context.unroute(apiRoutes);
  await context.unroute(userInfoRoute);
};

export const commands = {
  resetState: (async () => resetState()) satisfies BrowserCommand<[]>,
  signIn,
  signOut,
  createFilm: (async (_context, film) => createFilm(film)) satisfies BrowserCommand<[FilmFixture]>,
  createGenre: (async (_context, name) => createGenre(name)) satisfies BrowserCommand<[string]>,
};

declare module "vitest/browser" {
  interface BrowserCommands {
    resetState: () => Promise<void>;
    signIn: () => Promise<void>;
    signOut: () => Promise<void>;
    createFilm: (film: FilmFixture) => Promise<{ id: string }>;
    createGenre: (name: string) => Promise<void>;
  }
}

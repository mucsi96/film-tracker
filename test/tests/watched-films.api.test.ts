import { beforeAll, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { filmCapture, submitCapture } from "../capture.ts";
import { createExtensionKey, createFilm } from "../db.ts";
import { pod } from "../pod.ts";

const api = `${pod.baseUrl}/api`;
const yesterday = "2026-12-31T18:00:00Z";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

function requestWatched(method: "PUT" | "DELETE", filmId: string, bearer = token): Promise<Response> {
  return fetch(`${api}/films/${filmId}/watched`, { method, headers: { authorization: `Bearer ${bearer}` } });
}

/** The watched time of the only stored film. */
async function watchedAt(): Promise<string | null> {
  const response = await fetch(`${api}/films`, { headers: { authorization: `Bearer ${token}` } });
  const films = (await response.json()) as { watchedAt: string | null }[];
  expect(films).toHaveLength(1);
  return films[0].watchedAt;
}

// The details mark a film and undo it (watched-films.ui.test.ts). Here: what
// they never request, and the server's own access checks.
describe("marking a film as watched", () => {
  test("Marked twice", async () => {
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Action"], watchedAt: yesterday });

    expect((await requestWatched("PUT", id)).status).toBe(204);
    expect(await watchedAt()).toBe(yesterday);
  });

  test("Undone twice", async () => {
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Action"] });

    expect((await requestWatched("DELETE", id)).status).toBe(204);
    expect(await watchedAt()).toBeNull();
  });

  test.each(["PUT", "DELETE"] as const)("Unknown film: %s", async (method) => {
    const response = await requestWatched(method, "00000000-0000-4000-8000-000000000000");

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 404,
      body: { error: "Not found" },
    });
  });

  test.each([
    { method: "PUT", stored: undefined },
    { method: "DELETE", stored: yesterday },
  ] as const)("Request with an extension key is rejected: $method", async ({ method, stored }) => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Action"], watchedAt: stored });

    expect((await requestWatched(method, id, "valid-key")).status).toBe(401);
    expect(await watchedAt()).toBe(stored ?? null);
  });

  test("Watched film captured again", async () => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });
    const capture = filmCapture();
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Action"],
      programId: capture.programId,
      watchedAt: yesterday,
    });

    expect((await submitCapture("valid-key", capture)).status).toBe(200);
    expect(await watchedAt()).toBe(yesterday);
  });
});

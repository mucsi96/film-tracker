import { beforeAll, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { filmCapture, submitCapture } from "../capture.ts";
import { createExtensionKey, createFilm, type FilmFixture } from "../db.ts";
import { pod } from "../pod.ts";

const api = `${pod.baseUrl}/api`;
const yesterday = "2026-12-31T18:00:00Z";
const unknownFilmId = "00000000-0000-4000-8000-000000000000";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

type Status = { watching: boolean; watchedAt: string | null };

const notWatched: Status = { watching: false, watchedAt: null };
const watching: Status = { watching: true, watchedAt: null };
const watchedYesterday: Status = { watching: false, watchedAt: yesterday };

/** Stores "Dune" with this status, as the only film. */
function createDune(status: Status, programId?: number): Promise<{ id: string }> {
  const film: FilmFixture = { title: "Dune", year: 2021, genres: ["Action"], programId };
  return createFilm({ ...film, watching: status.watching, watchedAt: status.watchedAt ?? undefined });
}

function request(
  method: "PUT" | "DELETE",
  mark: "watched" | "watching",
  filmId: string,
  bearer = token,
): Promise<Response> {
  return fetch(`${api}/films/${filmId}/${mark}`, { method, headers: { authorization: `Bearer ${bearer}` } });
}

/** The status of the only stored film. */
async function storedStatus(): Promise<Status> {
  const response = await fetch(`${api}/films`, { headers: { authorization: `Bearer ${token}` } });
  const films = (await response.json()) as Status[];
  expect(films).toHaveLength(1);
  return { watching: films[0].watching, watchedAt: films[0].watchedAt };
}

// The details set a film's status (watched-films.ui.test.ts). Here: what they
// never request, and the server's own access checks.
describe("marking a film as watched", () => {
  test("Marked twice", async () => {
    const { id } = await createDune(watchedYesterday);

    expect((await request("PUT", "watched", id)).status).toBe(204);
    expect(await storedStatus()).toEqual(watchedYesterday);
  });

  test("Undone twice", async () => {
    const { id } = await createDune(notWatched);

    expect((await request("DELETE", "watched", id)).status).toBe(204);
    expect(await storedStatus()).toEqual(notWatched);
  });
});

describe("marking a film as being watched", () => {
  test("Marked as being watched twice", async () => {
    const { id } = await createDune(watching);

    expect((await request("PUT", "watching", id)).status).toBe(204);
    expect(await storedStatus()).toEqual(watching);
  });

  test("Undone twice", async () => {
    const { id } = await createDune(notWatched);

    expect((await request("DELETE", "watching", id)).status).toBe(204);
    expect(await storedStatus()).toEqual(notWatched);
  });

  test("Undone for a watched film", async () => {
    const { id } = await createDune(watchedYesterday);

    expect((await request("DELETE", "watching", id)).status).toBe(204);
    expect(await storedStatus()).toEqual(watchedYesterday);
  });
});

describe("marking either way", () => {
  test.each([
    { method: "PUT", mark: "watched" },
    { method: "DELETE", mark: "watched" },
    { method: "PUT", mark: "watching" },
    { method: "DELETE", mark: "watching" },
  ] as const)("Unknown film: $method $mark", async ({ method, mark }) => {
    const response = await request(method, mark, unknownFilmId);

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 404,
      body: { error: "Not found" },
    });
  });

  test.each([
    { method: "PUT", mark: "watched", stored: notWatched },
    { method: "DELETE", mark: "watched", stored: watchedYesterday },
    { method: "PUT", mark: "watching", stored: notWatched },
    { method: "DELETE", mark: "watching", stored: watching },
  ] as const)("Request with an extension key is rejected: $method $mark", async ({ method, mark, stored }) => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });
    const { id } = await createDune(stored);

    expect((await request(method, mark, id, "valid-key")).status).toBe(401);
    expect(await storedStatus()).toEqual(stored);
  });

  test.each([
    { name: "Watched film captured again", stored: watchedYesterday },
    { name: "Film being watched captured again", stored: watching },
  ])("$name", async ({ stored }) => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });
    const capture = filmCapture();
    await createDune(stored, capture.programId);

    expect((await submitCapture("valid-key", capture)).status).toBe(200);
    expect(await storedStatus()).toEqual(stored);
  });
});

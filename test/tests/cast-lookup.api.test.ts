import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { filmCapture, submitCapture } from "../capture.ts";
import { createExtensionKey, getActors, getTmdbId } from "../db.ts";
import { changeTmdbCast, makeTmdbFail, makeTmdbSlow, resetTmdb } from "../tmdb.ts";

// The cast lookup after a capture, against the mock TMDB. Step 10.2 moves what the
// extension's toast and the film list show to `ui` tests.
const key = "capture-key";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

beforeEach(async () => {
  await createExtensionKey({ name: "Windows Chrome", key, createdAt: "2026-12-10T09:30:00Z" });
});

type ListedFilm = { title: string; cast: string[]; castLookup: string };

async function capture(programId: number, title: string, year: number): Promise<{ castLookup: string }> {
  const response = await submitCapture(key, filmCapture({ programId, title, year }));
  expect(response.status).toBe(200);
  return response.json();
}

async function listFilms(q?: string): Promise<ListedFilm[]> {
  const response = await fetch(`http://localhost:8150/api/films${q ? `?q=${encodeURIComponent(q)}` : ""}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const films = (await response.json()) as ListedFilm[];
  return films.map(({ title, cast, castLookup }) => ({ title, cast, castLookup }));
}

const sixteenBlocksCast = ["Bruce Willis", "Anna Beispiel", "Ben Muster", "Clara Probe", "David Vorlage"];

// TMDB answers after 12 s; the API gives up after 10 s.
const lookupTimeout = { timeout: 30_000 };

describe("cast lookup", () => {
  test("links a film found by title and year to the first result and its top 5 cast in billing order", async () => {
    expect(await capture(1, "16 Blocks", 2006)).toMatchObject({ castLookup: "found" });

    expect(await listFilms()).toEqual([{ title: "16 Blocks", cast: sixteenBlocksCast, castLookup: "found" }]);
    expect(await getTmdbId(1)).toBe(2207);
  });

  test("searches again with the part of the title before ' - '", async () => {
    const title = "The Royal Nanny - Ein königlicher Geheimauftrag";

    expect(await capture(1, title, 2022)).toMatchObject({ castLookup: "found" });

    expect(await listFilms()).toEqual([{ title, cast: ["Jana Rolle", "Karl Figur"], castLookup: "found" }]);
  });

  test("saves a film TMDB has no movie for without cast", async () => {
    expect(await capture(1, "Der Wintergarten", 2024)).toMatchObject({ castLookup: "notFound" });

    expect(await listFilms()).toEqual([{ title: "Der Wintergarten", cast: [], castLookup: "notFound" }]);
    expect(await getTmdbId(1)).toBeNull();
  });

  test("saves the film when TMDB does not answer within 10 seconds", lookupTimeout, async () => {
    await makeTmdbSlow();

    expect(await capture(1, "16 Blocks", 2006)).toMatchObject({ castLookup: "failed" });

    expect(await listFilms()).toEqual([{ title: "16 Blocks", cast: [], castLookup: "failed" }]);
  });

  test("keeps the earlier cast when TMDB does not answer on a re-capture", lookupTimeout, async () => {
    await capture(1, "16 Blocks", 2006);
    await makeTmdbSlow();

    expect(await capture(1, "16 Blocks", 2006)).toMatchObject({ castLookup: "failed" });

    expect(await listFilms()).toEqual([{ title: "16 Blocks", cast: sixteenBlocksCast, castLookup: "failed" }]);
    expect(await getTmdbId(1)).toBe(2207);
  });

  test("retries the lookup on a re-capture after a failure", async () => {
    await makeTmdbFail();
    expect(await capture(1, "16 Blocks", 2006)).toMatchObject({ castLookup: "failed" });
    await resetTmdb();

    expect(await capture(1, "16 Blocks", 2006)).toMatchObject({ castLookup: "found" });

    expect(await listFilms()).toEqual([{ title: "16 Blocks", cast: sixteenBlocksCast, castLookup: "found" }]);
  });

  test("stores an actor of two films once", async () => {
    await capture(1, "16 Blocks", 2006);
    await capture(2, "Stirb langsam", 1988);

    expect((await getActors()).filter(({ name }) => name === "Bruce Willis")).toEqual([
      { tmdbPersonId: 62, name: "Bruce Willis", films: 2 },
    ]);
    expect((await listFilms("willis")).map(({ title }) => title)).toEqual(["Stirb langsam", "16 Blocks"]);
  });

  test("replaces the cast when TMDB returns a different top 5 on a re-capture", async () => {
    await capture(1, "16 Blocks", 2006);
    await changeTmdbCast("16 Blocks");

    await capture(1, "16 Blocks", 2006);

    expect(await listFilms()).toEqual([
      {
        title: "16 Blocks",
        cast: [
          "Neue Darstellerin",
          "Zweiter Darsteller",
          "Dritte Darstellerin",
          "Vierter Darsteller",
          "Fünfte Darstellerin",
        ],
        castLookup: "found",
      },
    ]);
  });
});

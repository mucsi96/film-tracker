import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { filmCapture, jpegBytes, jpegPoster, submitCapture } from "../capture.ts";
import { createExtensionKey, getFilmSentences, getPosterFiles, getPosterPath, getStoredCounts } from "../db.ts";
import { whilePaused } from "../pod.ts";

// A capture through the extension is tested in film-capture.ui.test.ts. Here:
// payloads the extension never builds and body limits, plus re-capture and an
// NLP outage, which the extension's tests do not cover yet.
const api = "http://localhost:8150/api";
const key = "capture-key";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

beforeEach(async () => {
  await createExtensionKey({ name: "Windows Chrome", key, createdAt: "2026-12-10T09:30:00Z" });
});

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(`${api}${path}`, { headers: { authorization: `Bearer ${token}` } });
  expect(response.status).toBe(200);
  return response.json();
}

async function capture(body: unknown): Promise<{ filmId: string; sentenceCount: number }> {
  const response = await submitCapture(key, body);
  expect(response.status).toBe(200);
  return response.json();
}

const nothingSaved = { films: 0, genres: 0, sentences: 0 };

describe("capture", () => {
  test("of a film captured before replaces its metadata, genres and sentences", async () => {
    const first = await capture(
      filmCapture({
        title: "Dune",
        genres: ["Abenteuer", "Science Fiction"],
        cues: [{ startMs: 1000, endMs: 2000, text: "Die Angst tötet das Bewusstsein." }],
      }),
    );

    const second = await capture(
      filmCapture({
        title: "Dune: Part One",
        genres: ["Science Fiction", "Action"],
        cues: [{ startMs: 5000, endMs: 7000, text: "Ich werde mich meiner Angst stellen." }],
      }),
    );

    expect(second.filmId).toBe(first.filmId);
    expect(await getJson("/films")).toEqual([
      expect.objectContaining({ title: "Dune: Part One", genres: ["Science Fiction", "Action"] }),
    ]);
    expect(await getJson("/genres")).toEqual(["Action", "Science Fiction"]);
    expect(await getFilmSentences(first.filmId)).toEqual([
      { startMs: 5000, endMs: 7000, text: "Ich werde mich meiner Angst stellen." },
    ]);
  });

  test.each([
    ["a series", filmCapture({ kind: "series" }), "Only films are supported"],
    ["no title", { ...filmCapture(), title: undefined }, "Title is required"],
    ["no year", { ...filmCapture(), year: undefined }, "Year is required"],
    ["no genre", filmCapture({ genres: [] }), "At least one genre is required"],
    [
      "no subtitle text",
      filmCapture({ cues: [{ startMs: 0, endMs: 1000, text: " " }] }),
      "At least one subtitle cue with text is required",
    ],
    [
      "a cue ending before it starts",
      filmCapture({ cues: [{ startMs: 2000, endMs: 1000, text: "Hallo." }] }),
      "A subtitle cue ends before it starts",
    ],
  ])("with %s is rejected and nothing is saved", async (_, body, error) => {
    const response = await submitCapture(key, body);

    expect({ status: response.status, body: await response.json() }).toEqual({ status: 400, body: { error } });
    expect(await getStoredCounts()).toEqual(nothingSaved);
  });

  test("is rejected and nothing is saved when the subtitles cannot be split into sentences", async () => {
    const response = await whilePaused("nlp", () => submitCapture(key));

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 503,
      body: { error: "The subtitles could not be split into sentences" },
    });
    expect(await getStoredCounts()).toEqual(nothingSaved);
  }, 45_000);

  test("accepts a body up to 5 MB", async () => {
    const description = "x".repeat(4 * 1024 * 1024);

    expect((await submitCapture(key, filmCapture({ description }))).status).toBe(200);
  });

  test("rejects a body over 5 MB", async () => {
    const description = "x".repeat(5 * 1024 * 1024);

    expect((await submitCapture(key, filmCapture({ description }))).status).toBe(413);
    expect(await getStoredCounts()).toEqual(nothingSaved);
  });
});

// A capture through the extension stores its poster (film-capture.ui.test.ts).
// Here: posters the extension never sends, and a re-capture with a new one.
describe("capture with a poster", () => {
  test("of a film captured before keeps only the latest poster", async () => {
    await capture(filmCapture({ poster: jpegPoster("first") }));

    const response = await submitCapture(key, filmCapture({ poster: jpegPoster("second") }));

    expect(await response.json()).toMatchObject({ posterSaved: true });
    const files = await getPosterFiles();
    expect(files.map(({ path }) => path)).toEqual([await getPosterPath(277130)]);
    expect(files[0].path).toMatch(/^posters\/277130-[0-9a-f]{16}\.jpg$/);
    expect(files[0].bytes.equals(jpegBytes("second"))).toBe(true);
  });

  test("of a film captured before gets a new poster URL, serving the new image", async () => {
    await capture(filmCapture({ poster: jpegPoster("first") }));
    const [first] = (await getJson("/films")) as { posterUrl: string }[];

    await capture(filmCapture({ poster: jpegPoster("second") }));

    const [second] = (await getJson("/films")) as { posterUrl: string }[];
    expect(second.posterUrl).not.toBe(first.posterUrl);
    const response = await fetch(new URL(second.posterUrl, api), { headers: { authorization: `Bearer ${token}` } });
    expect(Buffer.from(await response.arrayBuffer()).equals(jpegBytes("second"))).toBe(true);
  });

  test("keeps the earlier poster when a re-capture has none", async () => {
    await capture(filmCapture({ poster: jpegPoster("first") }));
    const [first] = await getPosterFiles();

    const response = await submitCapture(key, filmCapture());

    expect(await response.json()).toMatchObject({ posterSaved: false });
    expect(await getPosterFiles()).toEqual([first]);
    expect(await getPosterPath(277130)).toBe(first.path);
  });

  test.each([
    ["of another image type", { contentType: "image/png", data: jpegBytes("png").toString("base64") }],
    ["whose bytes are not a JPEG", { contentType: "image/jpeg", data: Buffer.from("<html>").toString("base64") }],
    ["that is not base64", { contentType: "image/jpeg", data: "not base64!" }],
    ["over 1 MB", { contentType: "image/jpeg", data: jpegBytes("x".repeat(1024 * 1024)).toString("base64") }],
  ])("%s is rejected and nothing is saved", async (_, poster) => {
    const response = await submitCapture(key, filmCapture({ poster }));

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 400,
      body: { error: "The poster must be a JPEG image of at most 1 MB" },
    });
    expect(await getStoredCounts()).toEqual(nothingSaved);
    expect(await getPosterFiles()).toEqual([]);
  });
});

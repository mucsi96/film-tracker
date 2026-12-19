import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { filmCapture, submitCapture } from "../capture.ts";
import { createExtensionKey, getFilmSentences, getStoredCounts } from "../db.ts";
import { whilePaused } from "../pod.ts";

// Captures come only from the extension, whose UI tests come with it. Until
// then, and for payloads the extension never builds, the API is tested here.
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
  test("saves the film and its subtitles as sentences", async () => {
    const { filmId, sentenceCount } = await capture(
      filmCapture({
        cues: [
          {
            startMs: 10000,
            endMs: 13000,
            text: "So schworen sie, das Königreich aus den Schatten heraus zu beschützen, behutsam",
          },
          { startMs: 13200, endMs: 15000, text: "und im Verborgenen." },
          { startMs: 16000, endMs: 18000, text: "Komm her! Wir müssen los." },
        ],
      }),
    );

    expect(sentenceCount).toBe(3);
    expect(await getJson("/films")).toEqual([
      {
        id: filmId,
        title: "The Royal Nanny - Ein königlicher Geheimauftrag",
        year: 2022,
        description: "Eine junge Agentin wird als Nanny in den Palast geschickt.",
        durationSeconds: 5021,
        genres: ["Romantik", "Komödie"],
        cast: [],
      },
    ]);
    expect(await getFilmSentences(filmId)).toEqual([
      {
        startMs: 10000,
        endMs: 15000,
        text: "So schworen sie, das Königreich aus den Schatten heraus zu beschützen, behutsam und im Verborgenen.",
      },
      { startMs: 16000, endMs: 18000, text: "Komm her!" },
      { startMs: 16000, endMs: 18000, text: "Wir müssen los." },
    ]);
  });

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

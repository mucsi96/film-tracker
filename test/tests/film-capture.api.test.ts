import { beforeEach, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { filmCapture, jpegBytes, submitCapture, type Cue } from "../capture.ts";
import { createExtensionKey, getPosterFiles, getStoredCounts, setLearnLanguageSettings } from "../db.ts";
import {
  makeOpenaiFail,
  makeOpenaiSkipSentence,
  makeOpenaiSlow,
  openaiRequests,
  setSentenceWords,
} from "../openai.ts";
import { pod } from "../pod.ts";

// A capture through the extension, and a re-capture, are tested in
// film-capture.ui.test.ts. Here: payloads the extension never builds and body limits.
const key = "capture-key";

beforeEach(async () => {
  await createExtensionKey({ name: "Windows Chrome", key, createdAt: "2026-12-10T09:30:00Z" });
});

const nothingSaved = { films: 0, genres: 0, sentences: 0 };

describe("capture", () => {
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

// A capture through the extension stores its poster, and a re-capture replaces
// or keeps it (film-capture.ui.test.ts). Here: posters the extension never sends.
describe("capture with a poster", () => {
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

/** Cues one second apart, each holding one sentence. */
function cues(...texts: string[]): Cue[] {
  return texts.map((text, index) => ({ startMs: index * 1000, endMs: index * 1000 + 800, text }));
}

/**
 * Captures the film through the pod's NLP and returns its word list as the owner downloads it: its
 * unknown words, while Learn Language knows none.
 */
async function captureWords(...texts: string[]): Promise<string> {
  await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
  const captured = await submitCapture(key, filmCapture({ cues: cues(...texts) }));
  expect(captured.status).toBe(200);
  const { filmId } = (await captured.json()) as { filmId: string };
  const response = await fetch(`${pod.baseUrl}/api/films/${filmId}/unknown-words.csv`, {
    headers: { authorization: `Bearer ${await getAccessToken()}` },
  });
  expect(response.status).toBe(200);
  return response.text();
}

// The download link is tested in films.ui.test.ts.
// Here: which lemmas a capture stores, which only the word list shows. Which words a sentence has is up
// to the language model, mocked in the pod; server/src/lemmas.rs has a test that asks the real one.
describe("capture lemmas", () => {
  test("Lemmas and occurrences are stored", async () => {
    await setSentenceWords({
      "Wir gingen nach Hause.": ["wir", "gehen", "nach", "haus"],
      "Wir gehen.": ["wir", "gehen"],
    });

    expect(await captureWords("Wir gingen nach Hause.", "Wir gehen.")).toBe(
      "lemma,occurrences\ngehen,2\nhaus,1\nnach,1\nwir,2\n",
    );
  });

  test("Words that are not counted are not stored", async () => {
    await setSentenceWords({
      "Hahnbert kommt.": ["kommen"],
      "Anna kommt um 8 Uhr!": ["kommen", "um", "uhr"],
      "Hm?": [],
    });

    expect(await captureWords("Hahnbert kommt.", "Anna kommt um 8 Uhr!", "Hm?")).toBe(
      "lemma,occurrences\nkommen,2\nuhr,1\num,1\n",
    );
  });

  test("Newly captured film", async () => {
    await setSentenceWords({ "Nimm das Schwert!": ["nehmen", "der", "schwert"] });

    expect(await captureWords("Nimm das Schwert!")).toBe("lemma,occurrences\nnehmen,1\nschwert,1\n");
  });

  test("Repeated words count every time", async () => {
    await setSentenceWords({ "Wir gehen.": ["wir", "gehen"] });

    expect(await captureWords("Wir gehen.", "Wir gehen.")).toBe("lemma,occurrences\ngehen,2\nwir,2\n");
  });

  test("Re-capture replaces the lemmas", async () => {
    await setSentenceWords({ "Wir gehen.": ["wir", "gehen"] });
    await captureWords("Das Königreich ist groß.");

    expect(await captureWords("Wir gehen.")).toBe("lemma,occurrences\ngehen,1\nwir,1\n");
  });

  test("Words of a film with more than 50 sentences are all counted", async () => {
    await setSentenceWords({ "Wir gehen.": ["wir", "gehen"], "Hast du Zeit?": ["haben", "du", "zeit"] });

    expect(await captureWords(...Array<string>(100).fill("Wir gehen."), "Hast du Zeit?")).toBe(
      "lemma,occurrences\ndu,1\ngehen,100\nhaben,1\nwir,100\nzeit,1\n",
    );
  });
});

describe("words from OpenAI", () => {
  // OpenAI answers after 22 s; the API gives up after 20 s.
  test.each([
    ["answers with a server error", makeOpenaiFail],
    ["does not answer in time", makeOpenaiSlow],
  ])("Words cannot be counted: OpenAI %s", { timeout: 40_000 }, async (_, breakOpenai) => {
    await breakOpenai();

    const response = await submitCapture(key);

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 503,
      body: { error: "The words of the subtitles could not be counted" },
    });
    expect(await getStoredCounts()).toEqual(nothingSaved);
  });

  test("Incomplete answer is asked for again", async () => {
    await setSentenceWords({ "Wir gehen.": ["wir", "gehen"], "Hast du Zeit?": ["haben", "du", "zeit"] });
    await makeOpenaiSkipSentence();

    expect(await captureWords("Wir gehen.", "Hast du Zeit?")).toBe(
      "lemma,occurrences\ndu,1\ngehen,1\nhaben,1\nwir,1\nzeit,1\n",
    );
    expect(await openaiRequests()).toHaveLength(2);
  });

  test("Only sentences are sent", async () => {
    const texts = Array<string>(60).fill("Wir gehen.");

    const response = await submitCapture(key, filmCapture({ title: "Der Wintergarten", cues: cues(...texts) }));

    expect(response.status).toBe(200);
    const requests = await openaiRequests();
    const numbered = texts.map((text, index) => `${index + 1}: ${text}`);
    expect(requests.map(({ input }) => input).sort()).toEqual([
      numbered.slice(0, 50).join("\n"),
      numbered.slice(50).join("\n"),
    ]);
    expect(requests.map(({ store }) => store)).toEqual([false, false]);
    expect(JSON.stringify(requests)).not.toContain("Wintergarten");
  });
});

import { beforeEach, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { filmCapture, jpegBytes, submitCapture, type Cue } from "../capture.ts";
import { createExtensionKey, getPosterFiles, getStoredCounts, setLearnLanguageSettings } from "../db.ts";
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
// Here: which lemmas a capture stores, which only the word list shows.
describe("capture lemmas", () => {
  test("Lemmas and occurrences are stored", async () => {
    expect(await captureWords("Wir gingen nach Hause.", "Wir gehen.")).toBe(
      "lemma,occurrences\ngehen,2\nhaus,1\nnach,1\nwir,2\n",
    );
  });

  test("Words that are not counted are not stored", async () => {
    expect(await captureWords("Hahnbert kommt.", "Anna kommt um 8 Uhr!")).toBe(
      "lemma,occurrences\nkommen,2\nuhr,1\num,1\n",
    );
  });

  test("Re-capture replaces the lemmas", async () => {
    await captureWords("Das Königreich ist groß.");

    expect(await captureWords("Wir gehen.")).toBe("lemma,occurrences\ngehen,1\nwir,1\n");
  });
});

/** The counted lemmas of a capture, as the word list shows them. */
async function countedWords(...texts: string[]): Promise<string[]> {
  const csv = await captureWords(...texts);
  return csv
    .trimEnd()
    .split("\n")
    .slice(1)
    .map((row) => row.split(",")[0]);
}

describe("counted words", () => {
  test("Inflected forms count as their lemma", async () => {
    expect(await countedWords("Wir gingen nach Hause.")).toEqual(["gehen", "haus", "nach", "wir"]);
  });

  test("Separable verb is rejoined", async () => {
    expect(await countedWords("Er fängt gerade an.")).toEqual(["anfangen", "er", "gerade"]);
  });

  test("Names, numbers and punctuation do not count", async () => {
    expect(await countedWords("Anna kommt um 8 Uhr!")).toEqual(["kommen", "uhr", "um"]);
  });

  test("Repeated words count every time", async () => {
    expect(await captureWords("Wir gehen.", "Wir gehen.")).toBe("lemma,occurrences\ngehen,2\nwir,2\n");
  });

  test("Fillers and exclamations", async () => {
    expect(await countedWords("Äh, hm, ich weiß nicht.")).toEqual(["ich", "nicht", "wissen"]);
  });

  test("Contracted verb", async () => {
    expect(await countedWords("Wie geht's?")).toEqual(["gehen", "wie"]);
  });

  test("Listed lemma", async () => {
    expect(await countedWords("Das Königreich.")).toContain("königreich");
  });

  // The NLP service leaves "geschoren" as it is. The list lacks that lemma, but has it as a form of "scheren".
  test("Wrong lemma, listed word form", async () => {
    expect(await countedWords("Die Schafe wurden geschoren.")).toContain("geschoren");
  });

  test("Name the language processing did not recognize", async () => {
    expect(await countedWords("Hahnbert kommt.", "Wir gehen.")).toEqual(["gehen", "kommen", "wir"]);
  });
});

describe("spoken forms count as their dictionary form", () => {
  test("Second person", async () => {
    expect(await countedWords("Hast du die Rosen im Wintergarten gegossen?")).toEqual([
      "der",
      "du",
      "gießen",
      "haben",
      "in",
      "rose",
      "wintergarten",
    ]);
  });

  test("Command", async () => {
    expect(await countedWords("Nimm das Schwert!")).toEqual(["der", "nehmen", "schwert"]);
  });

  test("Noun and verb written alike", async () => {
    const words = await captureWords("Nach der Heirat ging sie.", "Willst du mich heiraten?");

    expect(words.split("\n")).toEqual(expect.arrayContaining(["heirat,1", "heiraten,1"]));
  });

  test("Separable verb in the second person", async () => {
    expect(await countedWords("Du siehst toll aus.")).toEqual(["aussehen", "du", "toll"]);
  });
});

import { beforeEach, describe, expect, test } from "vitest";
import { filmCapture, jpegBytes, submitCapture } from "../capture.ts";
import { createExtensionKey, getPosterFiles, getStoredCounts } from "../db.ts";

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

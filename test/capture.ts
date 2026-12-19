// Captures as the extension submits them to POST /api/extension/films.

export type Cue = { startMs: number; endMs: number; text: string };

/** A poster image as the extension sends it: its content type and its bytes in base64. */
export type Poster = { contentType: string; data: string };

/**
 * Bytes that start like a JPEG, which is all the API checks of the image,
 * followed by `content`, so two contents give two different posters.
 */
export function jpegBytes(content: string): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(content)]);
}

export function jpegPoster(content: string): Poster {
  return { contentType: "image/jpeg", data: jpegBytes(content).toString("base64") };
}

export type Capture = {
  kind: string;
  programId: number;
  url: string;
  title: string;
  description?: string;
  year: number;
  durationSeconds?: number;
  genres: string[];
  poster?: Poster;
  cues: Cue[];
};

/** A valid film capture; pass only what the test is about. */
export function filmCapture(capture: Partial<Capture> = {}): Capture {
  return {
    kind: "film",
    programId: 277130,
    url: "https://plus.rtl.de/video-tv/filme/the-royal-nanny-p_277130/video/the-royal-nanny-c_1",
    title: "The Royal Nanny - Ein königlicher Geheimauftrag",
    description: "Eine junge Agentin wird als Nanny in den Palast geschickt.",
    year: 2022,
    durationSeconds: 5021,
    genres: ["Romantik", "Komödie"],
    cues: [{ startMs: 10000, endMs: 13000, text: "Komm her! Wir müssen los." }],
    ...capture,
  };
}

/** Sends a capture with the extension key, as the extension's service worker does. */
export function submitCapture(
  key: string | null,
  capture: unknown = filmCapture(),
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch("http://localhost:8150/api/extension/films", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
      ...(key ? { authorization: `Bearer ${key}` } : {}),
    },
    body: typeof capture === "string" ? capture : JSON.stringify(capture),
  });
}

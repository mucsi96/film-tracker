// Captures as the extension submits them to POST /api/extension/films.

export type Cue = { startMs: number; endMs: number; text: string };

export type Capture = {
  kind: string;
  programId: number;
  url: string;
  title: string;
  description?: string;
  year: number;
  durationSeconds?: number;
  genres: string[];
  posterUrl?: string;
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

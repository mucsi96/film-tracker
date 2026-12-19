import { describe, expect, it } from "vitest";
import {
  capturePayload,
  filmMetadata,
  parseDuration,
  parsePlayerUrl,
  parseSegment,
  subtitleSegmentUrls,
  videoKind,
  type Cue,
  type PlayerUrl,
} from "./rtl.ts";

// Synthetic pages and segments with a made-up film; only the parts the parsers read.
const html = (source: string) => new DOMParser().parseFromString(source, "text/html");
const jsonLd = (item: unknown) => `<script type="application/ld+json">${JSON.stringify(item)}</script>`;

const program = "https://plus.rtl.de/der-wintergarten-p_123456";
const playerUrl = `${program}/video/der-wintergarten-c_654321`;

const movie = {
  "@type": "Movie",
  name: "Der Wintergarten",
  description: "Eine Gärtnerin erbt ein Gewächshaus.",
  duration: "PT1H25M57S",
  image: "https://images.example/poster.jpg",
};

// The page has other JSON-LD too; only the video's counts.
const playerWith = (video: unknown) => html(jsonLd({ "@type": "WebPage" }) + jsonLd(video));
const programWith = (line: string) => html(`<main><h1>Der Wintergarten</h1><p>${line}</p><p>Mehr</p></main>`);

const filmPlayer = () => playerWith(movie);
const filmProgram = () => programWith("Film • Romantik • 2025 • 1 Std. 25 Min.");

/** A segment as the collector reads it with `Response.text()`: TTML inside binary data. */
const segment = (paragraphs: string) =>
  new TextDecoder().decode(
    new Uint8Array([0, 0, 0xff, 0xfe, ...new TextEncoder().encode(tt(paragraphs)), 0, 0xff]),
  );

function tt(paragraphs: string): string {
  return `<?xml version="1.0" encoding="utf-8"?><tt xmlns="http://www.w3.org/ns/ttml" xml:lang="de"><body><div>${paragraphs}</div></body></tt>`;
}

describe("parsePlayerUrl", () => {
  it("reads the program id and the program page of a player page", () => {
    expect(parsePlayerUrl(playerUrl)).toEqual({ programId: 123456, url: playerUrl, programUrl: program });
  });

  it("drops the query and the fragment from the page address", () => {
    expect(parsePlayerUrl(`${playerUrl}?autoplay=true#t=10`)?.url).toBe(playerUrl);
  });

  it.each([
    ["the home page", "https://plus.rtl.de/"],
    ["a program page", program],
    ["another host", playerUrl.replace("plus.rtl.de", "example.com")],
    ["plain http", playerUrl.replace("https:", "http:")],
    ["a path without a clip id", `${program}/video/der-wintergarten`],
    ["a longer path", `${playerUrl}/extra`],
    ["no address", "not a url"],
  ])("rejects %s", (_, url) => {
    expect(parsePlayerUrl(url)).toBeNull();
  });
});

describe("parseDuration", () => {
  it.each([
    ["PT1H25M57S", 5157],
    ["PT41M", 2460],
    ["PT2H", 7200],
  ])("reads %s as %i seconds", (iso, seconds) => {
    expect(parseDuration(iso)).toBe(seconds);
  });

  it.each(["", "PT", "1H25M", "PT1H25M57", "1 Std. 25 Min."])("rejects %j", (iso) => {
    expect(parseDuration(iso)).toBeNull();
  });
});

describe("videoKind", () => {
  it("is a film when the player page describes a movie and the program page line starts with Film", () => {
    expect(videoKind(filmPlayer(), filmProgram())).toBe("film");
  });

  it("is a series when the player page describes an episode", () => {
    expect(videoKind(playerWith({ "@type": "TVEpisode" }), programWith("Serie • Comedy • 2026 • 23 Min."))).toBe(
      "series",
    );
  });

  it.each([
    ["the program page line does not start with Film", movie, "Serie • Comedy • 2026 • 23 Min."],
    ["the program page has no line", movie, ""],
    ["the player page describes neither", { "@type": "VideoObject" }, "Film • Romantik • 2025"],
  ])("cannot tell when %s", (_, video, line) => {
    expect(videoKind(playerWith(video), programWith(line))).toBe("unknown");
  });

  it("cannot tell without JSON-LD it can read", () => {
    const player = html(`<script type="application/ld+json">{not json</script>`);
    expect(videoKind(player, filmProgram())).toBe("unknown");
  });
});

describe("filmMetadata", () => {
  it("reads a film from its player page and its program page", () => {
    expect(filmMetadata(filmPlayer(), filmProgram())).toEqual({
      ok: true,
      value: {
        title: "Der Wintergarten",
        description: "Eine Gärtnerin erbt ein Gewächshaus.",
        durationSeconds: 5157,
        posterUrl: "https://images.example/poster.jpg",
        year: 2025,
        genres: ["Romantik"],
      },
    });
  });

  it("reads every genre between the kind and the year", () => {
    const result = filmMetadata(filmPlayer(), programWith("Film • Romantik • Komödie • 2022 • 1 Std. 22 Min."));
    expect(result.ok && result.value).toMatchObject({ year: 2022, genres: ["Romantik", "Komödie"] });
  });

  it("leaves out what the player page does not say besides the title", () => {
    expect(filmMetadata(playerWith({ "@type": "Movie", name: " Film " }), filmProgram())).toEqual({
      ok: true,
      value: { title: "Film", year: 2025, genres: ["Romantik"] },
    });
  });

  it("refuses a series episode", () => {
    expect(filmMetadata(playerWith({ "@type": "TVEpisode", name: "Folge 1" }), filmProgram())).toEqual({
      ok: false,
      error: "Series are not supported yet, only films.",
    });
  });

  it("refuses a video it cannot tell is a film", () => {
    expect(filmMetadata(filmPlayer(), programWith("Serie • Comedy • 2026"))).toEqual({
      ok: false,
      error: "Could not tell whether this video is a film.",
    });
  });

  it.each([
    ["the year", "Film • Romantik • 1 Std. 25 Min."],
    ["the genre", "Film • 2025 • 1 Std. 25 Min."],
    ["the year and the genre", "Film"],
  ])("names %s when the program page does not show it", (missing, line) => {
    expect(filmMetadata(filmPlayer(), programWith(line))).toEqual({
      ok: false,
      error: `Capture failed: ${missing} could not be read from the RTL+ program page.`,
    });
  });

  it("fails without a title on the player page", () => {
    expect(filmMetadata(playerWith({ ...movie, name: " " }), filmProgram())).toEqual({
      ok: false,
      error: "Capture failed: the title could not be read from the RTL+ player page.",
    });
  });
});

describe("parseSegment", () => {
  it("reads the cues, with line breaks turned into spaces, whitespace collapsed and empty cues dropped", () => {
    const cues = parseSegment(
      segment(
        `<p begin="00:13:00.240" end="00:13:05.520"><span>  Hast du die Rosen im</span><br/><span>Wintergarten  gegossen?</span></p>` +
          `<p begin="00:13:06.000" end="00:13:07.000"><span> </span><br/></p>` +
          `<p begin="01:02:03" end="01:02:04.05">Gleich.</p>`,
      ),
    );
    expect(cues).toEqual([
      { startMs: 780240, endMs: 785520, text: "Hast du die Rosen im Wintergarten gegossen?" },
      { startMs: 3723000, endMs: 3724050, text: "Gleich." },
    ]);
  });

  it("decodes entities", () => {
    const cues = parseSegment(segment(`<p begin="00:00:01.000" end="00:00:02.000">Wie w&#228;r&apos;s?</p>`));
    expect(cues.map((cue) => cue.text)).toEqual(["Wie wär's?"]);
  });

  it("reads nothing from a segment without TTML", () => {
    expect(parseSegment("not found")).toEqual([]);
  });

  it("fails on a time it cannot read, instead of losing the cue", () => {
    expect(() => parseSegment(segment(`<p begin="12.5s" end="13s">Ja.</p>`))).toThrow('Unsupported subtitle time "12.5s"');
  });
});

describe("subtitleSegmentUrls", () => {
  const track = "https://cdn.example/film/textstream_deu=1000";

  it("lists the German subtitle segments a minute apart, up to the duration, from one the player loaded", () => {
    const loaded = ["https://cdn.example/film/video=5000-60000.dash", `${track}-60000.dash?token=abc`];
    expect(subtitleSegmentUrls(loaded, 150)).toEqual([`${track}-0.dash`, `${track}-60000.dash`, `${track}-120000.dash`]);
  });

  it("finds the track from its initialization segment too", () => {
    expect(subtitleSegmentUrls([`${track}.dash`], 60)).toEqual([`${track}-0.dash`]);
  });

  it.each([
    ["nothing was loaded", []],
    ["only another language was loaded", ["https://cdn.example/film/textstream_eng=1000-0.dash"]],
  ])("finds none when %s", (_, loaded) => {
    expect(subtitleSegmentUrls(loaded, 150)).toBeNull();
  });
});

describe("capturePayload", () => {
  const page = parsePlayerUrl(playerUrl) as PlayerUrl;
  const metadata = { title: "Der Wintergarten", year: 2025, genres: ["Romantik"] };
  const cue = (startMs: number, endMs: number, text: string): Cue => ({ startMs, endMs, text });

  it("submits the film with every cue once, ordered by start then end", () => {
    const first = [cue(2000, 3000, "b"), cue(1000, 1800, "a")];
    const second = [cue(1000, 1800, "a"), cue(2000, 2500, "c"), cue(1000, 1800, "other text")];

    expect(capturePayload(page, metadata, [second, first])).toEqual({
      kind: "film",
      programId: 123456,
      url: playerUrl,
      ...metadata,
      cues: [cue(1000, 1800, "a"), cue(1000, 1800, "other text"), cue(2000, 2500, "c"), cue(2000, 3000, "b")],
    });
  });
});

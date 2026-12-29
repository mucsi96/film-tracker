import { describe, expect, it } from "vitest";
import {
  capturePayload,
  filmImages,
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
  // The clip's image, a still from the film; the poster is the key art on the program page.
  image: "https://images.example/still.jpg",
};

const keyArt = "https://images.example/key-art.jpg";

// The page has other JSON-LD too; only the video's counts.
const playerWith = (video: unknown) => html(jsonLd({ "@type": "WebPage" }) + jsonLd(video));
const programId = 123456;

/**
 * A program page as RTL+ sends it to a signed-in visitor: the app renders it in the browser, so the
 * line under the title, such as `Film • Romantik • 2025 • 1 Std. 25 Min.`, is only in the state the
 * server embeds. Its first item holds the kind and genres (`highlight`) and the year and runtime
 * (`extraDetails`). Its `og:image` is the program's key art.
 */
function programWith(
  highlight: string | null,
  extraDetails: string | null = null,
  { id = programId, poster }: { id?: number; poster?: string } = {},
): Document {
  const item = { itemContent: { title: null, highlight, extraDetails } };
  const block = { content: { contentTemplateId: "Jumbotron", items: [item] } };
  const reduxState = { layout: { layouts: { main: { program: { [id]: { blocks: [block] } } } } } };
  const state = { __reduxState: JSON.stringify(reduxState), __tanstackQueryState: { queries: [] } };
  return html(
    (poster ? `<meta property="og:image" content="${poster}">` : "") +
      `<script>\n(function (root) {\n/* -- Data -- */\nroot.__dehydratedState = ${JSON.stringify(state)};\n}(this));\n</script>` +
      `<main><h1>Der Wintergarten</h1></main>`,
  );
}

const filmPlayer = () => playerWith(movie);
const filmProgram = () => programWith("Film • Romantik", "2025 • 1 Std. 25 Min.", { poster: keyArt });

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

describe("filmImages", () => {
  const programPath = "/der-wintergarten-p_123456";
  const playerPath = `${programPath}/video/der-wintergarten-c_654321`;
  const picture = '<picture><img alt=""></picture>';
  const posterCard = (path: string) => `<article><a id="${path}" href="${path}">${picture}</a></article>`;

  /** Each image found, as the id of the element that holds the picture with its program id. */
  const imagesIn = (source: string) => [...filmImages(html(source))].map(([frame, id]) => [frame.id, id]);

  it.each([
    ["a poster card", `<article><a id="frame" href="${programPath}">${picture}</a></article>`],
    ["a Top 10 card", `<article><a href="${programPath}"><span>1</span><div id="frame">${picture}</div></a></article>`],
    [
      "a wide card with a program link beside the image",
      `<article><div id="frame">${picture}</div><div><a href="${programPath}">Der Wintergarten</a></div></article>`,
    ],
    [
      "a wide card with a player link beside the image",
      `<article><div id="frame">${picture}</div><div><a href="${playerPath}">Weiterschauen</a></div></article>`,
    ],
    [
      "a large header with links among its buttons",
      `<div><div><div id="frame">${picture}</div></div><div><a href="${playerPath}">Ansehen</a><a href="${programPath}">Details</a></div></div>`,
    ],
    ["a full address with a query", `<article><a id="frame" href="https://plus.rtl.de${programPath}?a=b">${picture}</a></article>`],
  ])("finds the image of %s", (_, card) => {
    // Another film on the page, so that only the card itself holds a single film.
    const page = `<main>${card}${posterCard("/im-nebel-p_7")}</main>`;

    expect(imagesIn(page)).toEqual([
      ["frame", programId],
      ["/im-nebel-p_7", 7],
    ]);
  });

  it("finds every image of a film shown several times", () => {
    const card = (id: string) => `<article><a id="${id}" href="${programPath}">${picture}</a></article>`;

    expect(imagesIn(card("first") + card("second"))).toEqual([
      ["first", programId],
      ["second", programId],
    ]);
  });

  it("finds no image for text links, which share a block", () => {
    const links = `<div><a href="${programPath}">Der Wintergarten</a><a href="/nachtzug-p_8">Nachtzug</a></div>`;

    expect(imagesIn(`<main>${posterCard("/im-nebel-p_7")}${links}</main>`)).toEqual([["/im-nebel-p_7", 7]]);
  });

  it("finds no image for a single text link on a page with another film's image", () => {
    const link = `<div><a href="${programPath}">Der Wintergarten</a></div>`;

    expect(imagesIn(`<main>${posterCard("/im-nebel-p_7")}${link}</main>`)).toEqual([["/im-nebel-p_7", 7]]);
  });

  it.each([
    ["a page below the program page", `${programPath}/suche`],
    ["another page", "/filme"],
    ["another site", `https://other.example${programPath}`],
  ])("finds no image for a link to %s", (_, path) => {
    expect(imagesIn(posterCard(path))).toEqual([]);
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
    expect(videoKind(filmPlayer(), filmProgram(), programId)).toBe("film");
  });

  it("is a series when the player page describes an episode", () => {
    const program = programWith("Serie • Comedy", "2026 • 23 Min.");
    expect(videoKind(playerWith({ "@type": "TVEpisode" }), program, programId)).toBe("series");
  });

  it.each([
    ["the program page line does not start with Film", movie, programWith("Serie • Comedy", "2026 • 23 Min.")],
    ["the program page has no line", movie, programWith(null)],
    ["the program page state is about another program", movie, programWith("Film • Romantik", "2025", { id: 999 })],
    ["the program page has no state", movie, html(`<main><h1>Der Wintergarten</h1><p>Film • Romantik • 2025</p></main>`)],
    ["the player page describes neither", { "@type": "VideoObject" }, programWith("Film • Romantik", "2025")],
  ])("cannot tell when %s", (_, video, program) => {
    expect(videoKind(playerWith(video), program, programId)).toBe("unknown");
  });

  it("cannot tell when the program page state is not JSON", () => {
    const program = html(`<script>root.__dehydratedState = {"__reduxState":"{not json"};</script>`);
    expect(videoKind(filmPlayer(), program, programId)).toBe("unknown");
  });

  it("cannot tell without JSON-LD it can read", () => {
    const player = html(`<script type="application/ld+json">{not json</script>`);
    expect(videoKind(player, filmProgram(), programId)).toBe("unknown");
  });
});

describe("filmMetadata", () => {
  it("reads a film from its player page and its program page, with the key art as the poster", () => {
    expect(filmMetadata(filmPlayer(), filmProgram(), programId)).toEqual({
      ok: true,
      value: {
        title: "Der Wintergarten",
        description: "Eine Gärtnerin erbt ein Gewächshaus.",
        durationSeconds: 5157,
        posterUrl: keyArt,
        year: 2025,
        genres: ["Romantik"],
      },
    });
  });

  it("reads every genre between the kind and the year", () => {
    const program = programWith("Film • Romantik • Komödie", "2022 • 1 Std. 22 Min.");
    const result = filmMetadata(filmPlayer(), program, programId);
    expect(result.ok && result.value).toMatchObject({ year: 2022, genres: ["Romantik", "Komödie"] });
  });

  it("leaves out what the pages do not say besides the title, the year and the genre", () => {
    const program = programWith("Film • Romantik", "2025 • 1 Std. 25 Min.");
    expect(filmMetadata(playerWith({ "@type": "Movie", name: " Film " }), program, programId)).toEqual({
      ok: true,
      value: { title: "Film", year: 2025, genres: ["Romantik"] },
    });
  });

  it("refuses a series episode", () => {
    expect(filmMetadata(playerWith({ "@type": "TVEpisode", name: "Folge 1" }), filmProgram(), programId)).toEqual({
      ok: false,
      error: "Series are not supported yet, only films.",
    });
  });

  it("refuses a video it cannot tell is a film", () => {
    expect(filmMetadata(filmPlayer(), programWith("Serie • Comedy", "2026"), programId)).toEqual({
      ok: false,
      error: "Could not tell whether this video is a film.",
    });
  });

  it.each([
    ["the year", "Film • Romantik", "1 Std. 25 Min."],
    ["the genre", "Film", "2025 • 1 Std. 25 Min."],
    ["the year and the genre", "Film", null],
  ])("names %s when the program page does not show it", (missing, highlight, extraDetails) => {
    expect(filmMetadata(filmPlayer(), programWith(highlight, extraDetails), programId)).toEqual({
      ok: false,
      error: `Capture failed: ${missing} could not be read from the RTL+ program page.`,
    });
  });

  it("fails without a title on the player page", () => {
    expect(filmMetadata(playerWith({ ...movie, name: " " }), filmProgram(), programId)).toEqual({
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
  const manifestAddress = "https://cdn.example/film/stream.mpd?token=abc";

  /** A DASH manifest with an audio track and the given text tracks; only the parts the parser reads. */
  const manifest = (textTracks: string) =>
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT2M30S"><Period id="1">` +
    `<AdaptationSet id="2" contentType="audio" mimeType="audio/mp4" lang="deu">` +
    `<SegmentTemplate timescale="48000" media="/film/a-$RepresentationID$-$Time$.dash"><SegmentTimeline><S t="0" d="122880" r="5"/></SegmentTimeline></SegmentTemplate>` +
    `<Representation id="audio1=96000"/></AdaptationSet>${textTracks}</Period></MPD>`;

  const textTrack = (lang: string, timeline: string, media = "/film/t-$RepresentationID$-$Time$.dash") =>
    `<AdaptationSet id="3" contentType="text" mimeType="application/mp4" lang="${lang}" codecs="stpp.ttml.im1t">` +
    `<Role schemeIdUri="urn:mpeg:dash:role:2011" value="subtitle"/>` +
    `<SegmentTemplate timescale="1000" initialization="/film/t-$RepresentationID$.dash" media="${media}">` +
    `<SegmentTimeline>${timeline}</SegmentTimeline></SegmentTemplate>` +
    `<Representation id="textstream_${lang}=1000" bandwidth="1000"/></AdaptationSet>`;

  it("lists every segment of the German subtitle track from its timeline, as addresses on the manifest's host", () => {
    const urls = subtitleSegmentUrls(
      manifest(textTrack("eng", `<S t="0" d="60000" r="2"/>`) + textTrack("deu", `<S t="0" d="60000" r="1"/><S d="30000"/>`)),
      manifestAddress,
    );
    expect(urls).toEqual([
      "https://cdn.example/film/t-textstream_deu=1000-0.dash",
      "https://cdn.example/film/t-textstream_deu=1000-60000.dash",
      "https://cdn.example/film/t-textstream_deu=1000-120000.dash",
    ]);
  });

  it("follows gaps in the timeline and resolves addresses relative to the manifest", () => {
    const urls = subtitleSegmentUrls(
      manifest(textTrack("deu", `<S t="1000" d="60000"/><S t="70000" d="5000"/>`, "t-$RepresentationID$-$Time$.dash")),
      manifestAddress,
    );
    expect(urls).toEqual([
      "https://cdn.example/film/t-textstream_deu=1000-1000.dash",
      "https://cdn.example/film/t-textstream_deu=1000-70000.dash",
    ]);
  });

  it("finds none when the film has no German subtitle track", () => {
    expect(subtitleSegmentUrls(manifest(textTrack("eng", `<S t="0" d="60000"/>`)), manifestAddress)).toBeNull();
  });

  it("fails on a manifest it cannot read", () => {
    expect(() => subtitleSegmentUrls("<MPD", manifestAddress)).toThrow("the film's stream manifest could not be read.");
  });

  it("fails on a German subtitle track without a segment timeline, instead of missing subtitles", () => {
    const track = textTrack("deu", "").replace("<SegmentTimeline></SegmentTimeline>", "");
    expect(() => subtitleSegmentUrls(manifest(track), manifestAddress)).toThrow(
      "the German subtitle track of the film's stream could not be read.",
    );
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

  it("sends the poster image instead of its address", () => {
    const poster = { contentType: "image/jpeg" as const, data: "/9j/4A==" };

    const payload = capturePayload(page, { ...metadata, posterUrl: "https://images.example/poster.jpg" }, [], poster);

    expect(payload).toEqual({ kind: "film", programId: 123456, url: playerUrl, ...metadata, poster, cues: [] });
  });

  it("sends no poster when it could not be fetched", () => {
    const payload = capturePayload(page, { ...metadata, posterUrl: "https://images.example/poster.jpg" }, []);

    expect(payload).not.toHaveProperty("poster");
    expect(payload).not.toHaveProperty("posterUrl");
  });
});

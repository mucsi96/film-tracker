// Mock of the RTL+ pages and subtitle segments the extension reads, served for
// https://plus.rtl.de, which the extension tests route here, and of the RTL+
// image host the server downloads posters from. Every page, film, subtitle and
// image is made up, in the shape the extension's parsers read: the player
// page's JSON-LD, the program page's embedded state, the stream's DASH manifest
// and TTML inside binary segments. Nothing is copied from RTL+.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type RequestListener, type ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { crc32, deflateSync } from "node:zlib";

type Video = {
  programId: number;
  slug: string;
  title: string;
  /** The JSON-LD type of the player page: a film is a `Movie`, a series episode a `TVEpisode`. */
  type: "Movie" | "TVEpisode";
  /**
   * The line under the program page title, as the program page state holds it: the kind and genres
   * (`highlight`), then the year and runtime (`extraDetails`).
   */
  highlight: string;
  extraDetails: string;
  /**
   * What the player has loaded: a stream manifest with or without a German subtitle track, or
   * nothing, as before the film is started.
   */
  stream: "german-subtitles" | "no-german-subtitles" | "not-started";
};

const videos: Video[] = [
  {
    programId: 100001,
    slug: "der-wintergarten",
    title: "Der Wintergarten",
    type: "Movie",
    highlight: "Film • Romantik • Drama",
    extraDetails: "2024 • 2 Min.",
    stream: "german-subtitles",
  },
  {
    programId: 100002,
    slug: "die-nachbarn",
    title: "Die Nachbarn - Folge 1",
    type: "TVEpisode",
    highlight: "Serie • Comedy",
    extraDetails: "2023 • 1 Staffel",
    stream: "german-subtitles",
  },
  {
    programId: 100003,
    slug: "der-fall-morgenrot",
    title: "Der Fall Morgenrot",
    type: "Movie",
    highlight: "Dokumentation • Krimi",
    extraDetails: "2022 • 2 Min.",
    stream: "german-subtitles",
  },
  {
    programId: 100004,
    slug: "sommer-am-see",
    title: "Sommer am See",
    type: "Movie",
    highlight: "Film • Komödie",
    extraDetails: "2 Min.",
    stream: "german-subtitles",
  },
  {
    programId: 100005,
    slug: "nachtzug",
    title: "Nachtzug",
    type: "Movie",
    highlight: "Film",
    extraDetails: "2021 • 2 Min.",
    stream: "german-subtitles",
  },
  {
    programId: 100006,
    slug: "stille-wasser",
    title: "Stille Wasser",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2020 • 2 Min.",
    stream: "no-german-subtitles",
  },
  {
    programId: 100007,
    slug: "spaeter-mal",
    title: "Später mal",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2019 • 2 Min.",
    stream: "not-started",
  },
];

/** Every video is 2 min 30 s long, so the extension reads three one-minute segments. */
const duration = "PT2M30S";

/**
 * The cues of each one-minute segment, by its start in ms. A cue that crosses
 * into the next minute is in both segments, as in real ones.
 */
const segments: Record<number, string> = {
  0:
    cue("00:00:05.000", "00:00:08.000", "Hast du die Rosen im<br/>Wintergarten gegossen?") +
    cue("00:00:58.000", "00:01:02.000", "Noch nicht, aber"),
  60000:
    cue("00:00:58.000", "00:01:02.000", "Noch nicht, aber") +
    cue("00:01:03.000", "00:01:05.000", "ich mache es gleich."),
  120000: cue("00:02:10.000", "00:02:12.000", "Danke! Bis morgen."),
};

function cue(begin: string, end: string, text: string): string {
  return `<p begin="${begin}" end="${end}"><span>${text.replace("<br/>", "</span><br/><span>")}</span></p>`;
}

/** TTML wrapped in binary data, as the segments of a DASH subtitle track are. */
function segment(cues: string): Buffer {
  const ttml =
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<tt xmlns="http://www.w3.org/ns/ttml" xml:lang="de"><body><div>${cues}</div></body></tt>`;
  return Buffer.concat([Buffer.from([0, 0, 0, 0x2c, 0x6d, 0x64, 0x61, 0x74]), Buffer.from(ttml), Buffer.from([0])]);
}

const SEGMENT = /^\/subtitles\/\d+\/textstream_deu=1000-(\d+)\.dash$/;
const MANIFEST = /^\/streams\/(\d+)\/manifest\.mpd$/;

/**
 * The stream's DASH manifest: an audio track, English subtitles and, when the film has them, German
 * subtitles in one-minute segments, as a segment timeline: two of a minute, then one of 30 s.
 */
function manifest(video: Video): string {
  const textTrack = (lang: string) =>
    `<AdaptationSet id="${lang}" contentType="text" mimeType="application/mp4" lang="${lang}" codecs="stpp.ttml.im1t">` +
    `<Role schemeIdUri="urn:mpeg:dash:role:2011" value="subtitle"/>` +
    `<SegmentTemplate timescale="1000" initialization="/subtitles/${video.programId}/$RepresentationID$.dash" ` +
    `media="/subtitles/${video.programId}/$RepresentationID$-$Time$.dash">` +
    `<SegmentTimeline><S t="0" d="60000" r="1"/><S d="30000"/></SegmentTimeline></SegmentTemplate>` +
    `<Representation id="textstream_${lang}=1000" bandwidth="1000"/></AdaptationSet>`;
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="${duration}"><Period id="1">` +
    `<AdaptationSet id="audio" contentType="audio" mimeType="audio/mp4" lang="deu">` +
    `<SegmentTemplate timescale="48000" media="/audio/${video.programId}/$RepresentationID$-$Time$.dash">` +
    `<SegmentTimeline><S t="0" d="2880000" r="2"/></SegmentTimeline></SegmentTemplate>` +
    `<Representation id="audio=96000"/></AdaptationSet>` +
    textTrack("eng") +
    (video.stream === "german-subtitles" ? textTrack("deu") : "") +
    `</Period></MPD>`
  );
}

const programPath = (video: Video) => `/${video.slug}-p_${video.programId}`;
const playerPath = (video: Video) => `${programPath(video)}/video/${video.slug}-c_${video.programId + 100000}`;

function playerPage(video: Video): string {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": video.type,
    name: video.title,
    description: `${video.title}: eine ausgedachte Geschichte für die Tests.`,
    duration,
    // On the mock's image host, the server's POSTER_HOST in the pod.
    image: `https://localhost:8155/images/${video.slug}.png`,
  };
  // The player loads the stream's manifest when the film starts.
  const player =
    video.stream === "not-started"
      ? ""
      : `<script>
          fetch("/streams/${video.programId}/manifest.mpd?token=test")
            .then((response) => response.text())
            .then(() => { document.getElementById("playback").textContent = "Wiedergabe läuft"; });
        </script>`;
  return page(
    video.title,
    `<script type="application/ld+json">${JSON.stringify({ "@type": "WebPage", name: "RTL+" })}</script>
     <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`,
    `<h1>${video.title}</h1><video></video><p id="playback">Wiedergabe gestoppt</p>${player}`,
  );
}

/**
 * A program page as RTL+ sends it to a signed-in visitor: the app renders it in the browser from
 * the state embedded in a script, so the line under the title is only in that state.
 */
function programPage(video: Video): string {
  const item = { itemContent: { title: null, highlight: video.highlight, extraDetails: video.extraDetails } };
  const block = { content: { contentTemplateId: "Jumbotron", items: [item] } };
  const reduxState = { layout: { layouts: { main: { program: { [video.programId]: { blocks: [block] } } } } } };
  const state = { __reduxState: JSON.stringify(reduxState), __tanstackQueryState: { queries: [] } };
  const script = `<script>\n(function (root) {\nroot.__dehydratedState = ${JSON.stringify(state)};\n}(this));\n</script>`;
  return page(video.title, script, `<main><h1>${video.title}</h1></main>`);
}

function page(title: string, head: string, body: string): string {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body>${body}</body></html>`;
}

/**
 * A poster as a solid-colour PNG, 2:3 like a film poster. The colour comes
 * from the name, so two names give two different images.
 */
function png(name: string): Buffer {
  const [red, green, blue] = createHash("sha256").update(name).digest();
  const [width, height] = [40, 60];
  const row = Buffer.from([0, ...Array.from({ length: width }, () => [red, green, blue]).flat()]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits per channel, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

const IMAGE = /^\/images\/([a-z0-9-]+)\.png$/;

/** The RTL+ image host's answers: a poster, an HTML page in its place, or an outage. */
function image(pathname: string, response: ServerResponse): boolean {
  if (pathname === "/images/html-page.jpg") {
    send(response, 200, "text/html", page("Nicht gefunden", "", "<h1>Kein Bild</h1>"));
    return true;
  }
  if (pathname === "/images/unavailable.jpg") {
    send(response, 503, "text/plain", "Service unavailable");
    return true;
  }
  const name = IMAGE.exec(pathname)?.[1];
  if (!name) return false;
  send(response, 200, "image/png", png(name));
  return true;
}

/** Paths requested since the last reset, so a test can check what the extension fetched. */
let requests: string[] = [];

const handler: RequestListener = (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  if (request.method === "GET" && pathname === "/health") return send(response, 200, "text/plain", "ok");
  if (request.method === "POST" && pathname === "/reset") {
    requests = [];
    return send(response, 204, "text/plain", "");
  }
  if (request.method === "GET" && pathname === "/requests") {
    return send(response, 200, "application/json", JSON.stringify(requests));
  }

  requests.push(pathname);
  if (image(pathname, response)) return;
  if (pathname === "/") return send(response, 200, "text/html", page("RTL+", "", "<h1>Startseite</h1>"));
  for (const video of videos) {
    if (pathname === playerPath(video)) return send(response, 200, "text/html", playerPage(video));
    if (pathname === programPath(video)) return send(response, 200, "text/html", programPage(video));
  }
  const streamOf = videos.find((video) => video.programId === Number(MANIFEST.exec(pathname)?.[1]));
  if (streamOf && streamOf.stream !== "not-started") {
    return send(response, 200, "application/dash+xml", manifest(streamOf));
  }
  // Every video has the same German subtitles.
  const cues = segments[Number(SEGMENT.exec(pathname)?.[1])];
  if (cues) return send(response, 200, "application/octet-stream", segment(cues));
  send(response, 404, "text/plain", "Not found");
};

function send(response: ServerResponse, status: number, type: string, body: string | Buffer): void {
  response.writeHead(status, { "content-type": type === "text/html" ? "text/html; charset=utf-8" : type });
  response.end(body);
}

// Plain HTTP for the tests on the host, and HTTPS for the server in the pod,
// which downloads posters over HTTPS only. The certificate is the test pod's
// own (see scripts/pod_up.sh), and the server trusts it through SSL_CERT_FILE.
const port = Number(process.env.PORT ?? 8154);
createServer(handler).listen(port, () => console.log(`Mock RTL+ listening on port ${port}`));

const tlsPort = Number(process.env.TLS_PORT ?? 8155);
const tls = { cert: readFileSync(process.env.TLS_CERT ?? "/certs/mock-rtl.crt"), key: readFileSync(process.env.TLS_KEY ?? "/certs/mock-rtl.key") };
createHttpsServer(tls, handler).listen(tlsPort, () => console.log(`Mock RTL+ image host listening on port ${tlsPort}`));

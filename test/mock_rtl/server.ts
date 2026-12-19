// Mock of the RTL+ pages and subtitle segments the extension reads, served for
// https://plus.rtl.de, which the extension tests route here. Every page, film
// and subtitle is made up, in the shape the extension's parsers read: the
// player page's JSON-LD, the program page's embedded state and TTML inside
// binary segments. Nothing is copied from RTL+.
import { createServer, type ServerResponse } from "node:http";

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
  /** Whether the player has loaded a German subtitle segment, as it does once they are turned on. */
  subtitlesOn: boolean;
};

const videos: Video[] = [
  {
    programId: 100001,
    slug: "der-wintergarten",
    title: "Der Wintergarten",
    type: "Movie",
    highlight: "Film • Romantik • Drama",
    extraDetails: "2024 • 2 Min.",
    subtitlesOn: true,
  },
  {
    programId: 100002,
    slug: "die-nachbarn",
    title: "Die Nachbarn - Folge 1",
    type: "TVEpisode",
    highlight: "Serie • Comedy",
    extraDetails: "2023 • 1 Staffel",
    subtitlesOn: true,
  },
  {
    programId: 100003,
    slug: "der-fall-morgenrot",
    title: "Der Fall Morgenrot",
    type: "Movie",
    highlight: "Dokumentation • Krimi",
    extraDetails: "2022 • 2 Min.",
    subtitlesOn: true,
  },
  {
    programId: 100004,
    slug: "sommer-am-see",
    title: "Sommer am See",
    type: "Movie",
    highlight: "Film • Komödie",
    extraDetails: "2 Min.",
    subtitlesOn: true,
  },
  {
    programId: 100005,
    slug: "nachtzug",
    title: "Nachtzug",
    type: "Movie",
    highlight: "Film",
    extraDetails: "2021 • 2 Min.",
    subtitlesOn: true,
  },
  {
    programId: 100006,
    slug: "stille-wasser",
    title: "Stille Wasser",
    type: "Movie",
    highlight: "Film • Drama",
    extraDetails: "2020 • 2 Min.",
    subtitlesOn: false,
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

const track = (video: Video) => `/subtitles/${video.programId}/textstream_deu=1000`;
const SEGMENT = /^\/subtitles\/\d+\/textstream_deu=1000-(\d+)\.dash$/;

const programPath = (video: Video) => `/${video.slug}-p_${video.programId}`;
const playerPath = (video: Video) => `${programPath(video)}/video/${video.slug}-c_${video.programId + 100000}`;

function playerPage(video: Video): string {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": video.type,
    name: video.title,
    description: `${video.title}: eine ausgedachte Geschichte für die Tests.`,
    duration,
    image: `https://images.example/${video.slug}.jpg`,
  };
  // The player loads the segment at the current position once subtitles are on.
  const subtitles = video.subtitlesOn
    ? `<script>
        fetch("${track(video)}-60000.dash")
          .then((response) => response.arrayBuffer())
          .then(() => { document.getElementById("subtitles").textContent = "Untertitel: Deutsch"; });
      </script>`
    : "";
  return page(
    video.title,
    `<script type="application/ld+json">${JSON.stringify({ "@type": "WebPage", name: "RTL+" })}</script>
     <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`,
    `<h1>${video.title}</h1><video></video><p id="subtitles">Untertitel: Aus</p>${subtitles}`,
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

/** Paths requested since the last reset, so a test can check what the extension fetched. */
let requests: string[] = [];

const server = createServer((request, response) => {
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
  if (pathname === "/") return send(response, 200, "text/html", page("RTL+", "", "<h1>Startseite</h1>"));
  for (const video of videos) {
    if (pathname === playerPath(video)) return send(response, 200, "text/html", playerPage(video));
    if (pathname === programPath(video)) return send(response, 200, "text/html", programPage(video));
  }
  // Every video has the same subtitles.
  const cues = segments[Number(SEGMENT.exec(pathname)?.[1])];
  if (cues) return send(response, 200, "application/octet-stream", segment(cues));
  send(response, 404, "text/plain", "Not found");
});

function send(response: ServerResponse, status: number, type: string, body: string | Buffer): void {
  response.writeHead(status, { "content-type": type === "text/html" ? "text/html; charset=utf-8" : type });
  response.end(body);
}

const port = Number(process.env.PORT ?? 8154);
server.listen(port, () => console.log(`Mock RTL+ listening on port ${port}`));

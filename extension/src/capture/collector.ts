// Runs in the RTL+ player page's own (MAIN) world, injected by the service worker when the toolbar
// button is clicked: only there are the watcher's notes visible and its segments fetched as the
// player fetches them. It finds the subtitle segments through the film's stream manifest, which the
// player loads when the film starts and the watcher (watcher.ts) notes. It decides the kind of video before it fetches any
// subtitles, fetches the poster, which the RTL+ image host allows from the page, and returns plain
// data; the service worker submits it.
import {
  capturePayload,
  filmMetadata,
  parsePlayerUrl,
  parseSegment,
  subtitleSegmentUrls,
  type Capture,
  type Cue,
  type Poster,
  type Result,
} from "./rtl.ts";
import { showToast } from "./toast.ts";

export async function collect(): Promise<Result<Capture>> {
  try {
    return await collectFilm();
  } catch (error) {
    return { ok: false, error: `Capture failed: ${error instanceof Error ? error.message : String(error)}` };
  }
}

async function collectFilm(): Promise<Result<Capture>> {
  const page = parsePlayerUrl(location.href);
  if (!page) return { ok: false, error: "Film Tracker captures only on an RTL+ film player page." };

  showToast("Film Tracker: reading the film…", "progress", null);
  // Without the RTL+ session: to a signed-in visitor the program page's og:image is the RTL+ logo,
  // not the program's key art. Both pages embed the state the year and genres are read from.
  // Past the HTTP cache, which answers with the signed-in page when that was opened shortly before.
  const program = await fetchText(page.programUrl, "the RTL+ program page", { credentials: "omit", cache: "no-store" });
  const metadata = filmMetadata(document, new DOMParser().parseFromString(program, "text/html"), page.programId);
  if (!metadata.ok) return metadata;

  // Only a manifest loaded on this film's player page, never another film's. There is none when the
  // film has not started, or when the page was opened before the extension was installed or updated.
  const manifestAddress = globalThis.filmTrackerManifests?.get(page.programId);
  if (!manifestAddress) {
    return {
      ok: false,
      error: "Film Tracker could not find the film's stream. Start the film and try again; if it is already playing, reload the page first.",
    };
  }
  const manifest = await fetchResponse(manifestAddress, "the film's stream manifest");
  const urls = subtitleSegmentUrls(await manifest.text(), manifest.url);
  if (!urls) return { ok: false, error: "This film has no German subtitles on RTL+." };

  const segments: Cue[][] = [];
  for (const [index, url] of urls.entries()) {
    showToast(`Film Tracker: collecting subtitles, minute ${index + 1} of ${urls.length}…`, "progress", null);
    segments.push(parseSegment(await fetchText(url, `subtitle segment ${index + 1} of ${urls.length}`)));
  }
  const poster = metadata.value.posterUrl ? await fetchPoster(metadata.value.posterUrl) : undefined;
  return { ok: true, value: capturePayload(page, metadata.value, segments, poster) };
}

/** RTL+ key art posters are JPEGs of about 150 KB; the API takes JPEGs of at most 1 MB. */
const POSTER_TYPE = "image/jpeg";
const MAX_POSTER_BYTES = 1024 * 1024;

/**
 * The poster as the API takes it, or nothing when it cannot be fetched or is not a JPEG of at most
 * 1 MB: the film is then captured without it. The image address asks for `format=auto`, and the
 * host answers a plain fetch, which accepts any type, with a JPEG.
 */
async function fetchPoster(url: string): Promise<Poster | undefined> {
  try {
    const response = await fetch(url, { credentials: "omit" });
    const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (!response.ok || type !== POSTER_TYPE) return undefined;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > MAX_POSTER_BYTES) return undefined;
    return { contentType: POSTER_TYPE, data: base64(bytes) };
  } catch {
    return undefined;
  }
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  // In chunks, as spreading a whole image into one call can exceed the argument limit.
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

async function fetchText(url: string, what: string, init?: RequestInit): Promise<string> {
  return (await fetchResponse(url, what, init)).text();
}

async function fetchResponse(url: string, what: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${what} could not be loaded (HTTP ${response.status}).`);
  return response;
}

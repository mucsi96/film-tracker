// Runs in the RTL+ player page's own (MAIN) world, injected by the service worker when the toolbar
// button is clicked: only there are the page's loaded resources visible and its segments fetched
// as the player fetches them. It decides the kind of video before it fetches any subtitles, and
// returns plain data; the service worker submits it.
import {
  capturePayload,
  filmMetadata,
  parsePlayerUrl,
  parseSegment,
  subtitleSegmentUrls,
  type Capture,
  type Cue,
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
  const program = await fetchText(page.programUrl, "the RTL+ program page");
  const metadata = filmMetadata(document, new DOMParser().parseFromString(program, "text/html"), page.programId);
  if (!metadata.ok) return metadata;

  const durationSeconds = metadata.value.durationSeconds ?? document.querySelector("video")?.duration ?? 0;
  const loaded = performance.getEntriesByType("resource").map((entry) => entry.name);
  const urls = subtitleSegmentUrls(loaded, Number.isFinite(durationSeconds) ? durationSeconds : 0);
  if (!urls) {
    return {
      ok: false,
      error: "No German subtitles have been loaded on this page. Turn on German subtitles, play a few seconds and try again.",
    };
  }

  const segments: Cue[][] = [];
  for (const [index, url] of urls.entries()) {
    showToast(`Film Tracker: collecting subtitles, minute ${index + 1} of ${urls.length}…`, "progress", null);
    segments.push(parseSegment(await fetchText(url, `subtitle segment ${index + 1} of ${urls.length}`)));
  }
  return { ok: true, value: capturePayload(page, metadata.value, segments) };
}

async function fetchText(url: string, what: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${what} could not be loaded (HTTP ${response.status}).`);
  return response.text();
}

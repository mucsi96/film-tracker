// Runs in every RTL+ page's own (MAIN) world from document start, as a content script, and notes the
// stream manifests the page loads, each under the film whose player page was open when it loaded.
// The collector, injected into the same world on a toolbar click, reads the current film's note.
// An observer sees every loaded resource, also after the page's resource timing buffer is full,
// which a playing film fills quickly, and it only watches, so the player works as without it.
import { parsePlayerUrl } from "./rtl.ts";

declare global {
  /** The address of the latest stream manifest seen on each film's player page, by program id. */
  var filmTrackerManifests: Map<number, string> | undefined;
}

const manifests = new Map<number, string>();
globalThis.filmTrackerManifests = manifests;

new PerformanceObserver((list) => {
  const page = parsePlayerUrl(location.href);
  if (!page) return;
  for (const entry of list.getEntries()) {
    // The player loads the film's DASH manifest when the film starts.
    if (URL.parse(entry.name)?.pathname.endsWith(".mpd")) manifests.set(page.programId, entry.name);
  }
}).observe({ type: "resource", buffered: true });

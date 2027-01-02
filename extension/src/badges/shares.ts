// The saved films' known shares, which the badges show. The content script asks the service worker
// for them with a message, so the key and the request stay out of RTL+ pages.
import { loadSettings } from "../options/settings.ts";

/** A saved film as `GET /api/extension/films` lists it; the counts are null when they are not available. */
export type FilmShare = {
  programId: number;
  wordCount: number | null;
  knownWordCount: number | null;
  watched: boolean;
  /** Missing from an API older than the extension, which then shows no "Watching" badge. */
  watching?: boolean;
};

/** The message a content script sends the service worker to get every saved film's share, or null. */
export const SHARES_REQUEST = "film-shares";

/** The message the service worker sends a tab after a capture there, so its badges ask for the shares again. */
export const SHARES_CHANGED = "film-shares-changed";

/**
 * Every saved film's share, for the service worker. Null when the extension is not configured or the
 * request fails: RTL+ then looks as without the extension.
 */
export async function loadShares(): Promise<FilmShare[] | null> {
  try {
    const settings = await loadSettings();
    if (!settings) return null;
    const response = await fetch(`${settings.apiOrigin}/api/extension/films`, {
      headers: { authorization: `Bearer ${settings.key}` },
    });
    if (!response.ok) throw new Error(`Film Tracker answered ${response.status}`);
    return (await response.json()) as FilmShare[];
  } catch (error) {
    console.warn("Could not load the saved films for the badges", error);
    return null;
  }
}

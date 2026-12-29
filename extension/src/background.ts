// The service worker: a click on the toolbar button captures the RTL+ film playing in the tab.
// The collector reads it inside the page; this sends it to Film Tracker with the extension key,
// so the key never reaches the page. It also gets the saved films' shares for the badges.
import { loadShares, SHARES_CHANGED, SHARES_REQUEST } from "./badges/shares.ts";
import type { Capture, Result } from "./capture/rtl.ts";
import { parsePlayerUrl } from "./capture/rtl.ts";
import { showToast, type ToastLink, type ToastState } from "./capture/toast.ts";
import { loadSettings, type Settings } from "./options/settings.ts";

type Outcome = { message: string; state: ToastState; link?: ToastLink };

chrome.action.onClicked.addListener((tab) => {
  if (tab.id !== undefined) void capture(tab.id, tab.url);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message !== SHARES_REQUEST) return;
  void (async () => sendResponse(await loadShares()))();
  return true; // The answer comes later.
});

async function capture(tabId: number, url: string | undefined): Promise<void> {
  const toast = ({ message, state, link }: Outcome) =>
    chrome.scripting
      .executeScript({ target: { tabId }, world: "MAIN", func: showToast, args: [message, state, link ?? null] })
      .catch((error: unknown) => console.warn("Could not show a message in the tab", error));

  if (!url || !parsePlayerUrl(url)) {
    await toast({ message: "Film Tracker captures only on an RTL+ film player page.", state: "error" });
    return;
  }
  const settings = await loadSettings();
  if (!settings) {
    await toast({
      message: "Film Tracker needs to be configured first: enter its API address and an extension key.",
      state: "error",
    });
    await chrome.runtime.openOptionsPage();
    return;
  }

  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      files: ["collector.js"],
    });
    const collected = injection?.result as Result<Capture> | undefined;
    if (!collected) throw new Error("the page did not return the film.");
    if (!collected.ok) {
      await toast({ message: collected.error, state: "error" });
      return;
    }
    await toast({ message: `Film Tracker: saving “${collected.value.title}”…`, state: "progress" });
    const outcome = await submit(settings, collected.value);
    await toast(outcome);
    if (outcome.state === "success") await refreshBadges(tabId);
  } catch (error) {
    await toast({ message: `Capture failed: ${error instanceof Error ? error.message : String(error)}`, state: "error" });
  }
}

/** The film is saved by now, so a tab that cannot be told only keeps its badges until it is reloaded. */
async function refreshBadges(tabId: number): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, SHARES_CHANGED);
  } catch (error) {
    console.warn("Could not refresh the badges in the tab", error);
  }
}

async function submit({ apiOrigin, key }: Settings, film: Capture): Promise<Outcome> {
  let response: Response;
  try {
    response = await fetch(`${apiOrigin}/api/extension/films`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(film),
    });
  } catch {
    return { message: `Capture failed: Film Tracker could not be reached at ${apiOrigin}.`, state: "error" };
  }

  if (response.status === 401) {
    return {
      message: "Capture failed: the extension key is invalid or revoked.",
      state: "error",
      link: { href: chrome.runtime.getURL("options.html"), text: "Open the options" },
    };
  }
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    sentenceCount?: number;
    posterSaved?: boolean;
    castLookup?: "found" | "notFound" | "failed";
  };
  if (!response.ok) {
    return { message: `Capture failed: ${body.error ?? `Film Tracker answered ${response.status}`}.`, state: "error" };
  }
  const withoutPoster = body.posterSaved ? "" : ", without a poster";
  const saved = `Saved “${film.title}” with ${body.sentenceCount} sentences${withoutPoster}.`;
  return { message: [saved, castNote[body.castLookup ?? "found"]].filter(Boolean).join(" "), state: "success" };
}

/** What the toast adds about the TMDB cast lookup after the film was saved. */
const castNote = {
  found: "",
  notFound: "No cast found on TMDB.",
  failed: "The cast lookup failed; capture the film again to retry.",
};

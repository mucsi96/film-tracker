// Runs in every RTL+ page as a content script, in the extension's own (isolated) world, and puts a
// badge with the known share on the image of each film saved in Film Tracker. RTL+ is a single-page
// app that adds, reuses and drops cards all the time, so the badges are compared with the images on
// the page after every change.
import { filmImages } from "../capture/rtl.ts";
import { SHARES_CHANGED, SHARES_REQUEST, type FilmShare } from "./shares.ts";

type Badge = { text: string; label: string };

/** Marks the extension's badges among RTL+'s own elements. */
const MARK = "data-film-tracker-badge";

/**
 * How long after the page's `load` event the first badges appear. React takes over RTL+'s HTML up to
 * 1 s after it, and renders the page again when it finds an element it does not know.
 */
const HYDRATION_MS = 1000;

const ready = hydrated();
let badges = new Map<number, Badge>();
let scheduled = false;
const observer = new MutationObserver(() => {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    showBadges(badges);
  });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message === SHARES_CHANGED) void refresh();
});
void refresh();

/**
 * Gets the shares and shows them from then on. Without an answer the page stays as it is: untouched
 * at first, and with its earlier badges after a capture.
 */
async function refresh(): Promise<void> {
  const [shares] = await Promise.all([
    chrome.runtime.sendMessage<string, FilmShare[] | null>(SHARES_REQUEST),
    ready,
  ]);
  if (!shares) return;
  badges = new Map(shares.map((share) => [share.programId, badgeOf(share)]));
  showBadges(badges);
  // Observing the same element again changes nothing.
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
}

async function hydrated(): Promise<void> {
  if (document.readyState !== "complete") {
    await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
  }
  await new Promise((resolve) => setTimeout(resolve, HYDRATION_MS));
}

function badgeOf({ wordCount, knownWordCount }: FilmShare): Badge {
  if (!wordCount || knownWordCount === null) return { text: "Saved", label: "Saved in Film Tracker" };
  // Rounded down, as in the web app.
  const share = `${Math.floor((knownWordCount * 100) / wordCount)}%`;
  return { text: share, label: `Saved in Film Tracker, ${share} of words known` };
}

/**
 * Makes the badges on the page match its film images. It writes nothing when they already do, so the
 * observer, which sees the badges too, comes to rest.
 */
function showBadges(badges: Map<number, Badge>): void {
  const missing = new Map<Element, Badge>();
  for (const [frame, programId] of filmImages(document)) {
    const badge = badges.get(programId);
    if (badge) missing.set(frame, badge);
  }
  for (const shown of document.querySelectorAll(`[${MARK}]`)) {
    const frame = shown.parentElement as Element;
    if (missing.get(frame)?.label === shown.ariaLabel) missing.delete(frame);
    else shown.remove();
  }
  for (const [frame, badge] of missing) frame.append(badgeElement(badge));
}

/**
 * A badge for the top right corner of the card or header around it, which RTL+ positions. It starts
 * from `all: initial` to keep RTL+'s styles out, and lets clicks through to the link under it. The
 * colors are DESIGN.md's success badge.
 */
function badgeElement({ text, label }: Badge): HTMLElement {
  const element = document.createElement("span");
  element.setAttribute(MARK, "");
  element.role = "img";
  element.ariaLabel = label;
  element.textContent = text;
  element.style.cssText = `all: initial; position: absolute; top: 8px; right: 8px; pointer-events: none;
    padding: 4px 8px; border-radius: 8px; background: hsl(145, 78%, 68%); color: hsl(145, 100%, 14%);
    font: 500 14px/20px system-ui, sans-serif; white-space: nowrap;`;
  return element;
}

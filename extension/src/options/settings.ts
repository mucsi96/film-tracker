// Where captures go and the key they are sent with, kept only in the extension's local storage.

export type Settings = {
  /** The Film Tracker origin, such as `https://film.example.com`. */
  apiOrigin: string;
  key: string;
};

export async function loadSettings(): Promise<Settings | null> {
  const { apiOrigin, key } = await chrome.storage.local.get(["apiOrigin", "key"]);
  return typeof apiOrigin === "string" && typeof key === "string" && apiOrigin && key ? { apiOrigin, key } : null;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set(settings);
}

/**
 * The origin of an API address the owner typed: HTTPS, or plain HTTP to localhost for a local
 * Film Tracker, because the key must not travel in the clear. Null for anything else.
 */
export function apiOrigin(address: string): string | null {
  const url = URL.parse(address.trim());
  if (url?.protocol === "https:") return url.origin;
  if (url?.protocol === "http:" && url.hostname === "localhost") return url.origin;
  return null;
}

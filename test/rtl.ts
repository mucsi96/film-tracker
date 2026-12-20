// Node only: the mock RTL+ in the test pod, which the extension tests route
// https://plus.rtl.de and the RTL+ image host to.
import { pod } from "./pod.ts";

const mock = pod.rtlUrl;

/** The mock's address for an RTL+ address. */
export function mockRtlUrl(rtlUrl: string): string {
  const { pathname, search } = new URL(rtlUrl);
  return `${mock}${pathname}${search}`;
}

/**
 * An image the mock's image host serves: a program's key art under the program id, or a clip's
 * still from the film under the clip id.
 */
export async function rtlImage(imageId: number): Promise<Buffer> {
  const response = await fetch(`${mock}/v2/images/${imageId}/raw`);
  if (!response.ok) throw new Error(`Mock RTL+ image ${imageId}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Forgets the requests the mock has seen. */
export async function resetRtl(): Promise<void> {
  const response = await fetch(`${mock}/reset`, { method: "POST" });
  if (!response.ok) throw new Error(`Mock RTL+ reset failed: ${response.status}`);
}

/**
 * Changes a film on the mock, as RTL+ might between two captures: its title, genres and subtitles.
 * Its key art stays, unless `keyArt` makes it a new image or unavailable. `POST /reset` undoes it.
 */
export async function changeRtlFilm(programId: number, change: { keyArt?: "new" | "unavailable" } = {}): Promise<void> {
  const response = await fetch(`${mock}/change`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ programId, ...change }),
  });
  if (!response.ok) throw new Error(`Mock RTL+ change of ${programId} failed: ${response.status}`);
}

/** The subtitle segments requested since the last reset. */
export async function rtlSegmentRequests(): Promise<string[]> {
  const response = await fetch(`${mock}/requests`);
  const paths = (await response.json()) as string[];
  return paths.filter((path) => path.includes("/textstream_"));
}

// Node only: the mock RTL+ in the test pod, which the extension tests route
// https://plus.rtl.de and the RTL+ image host to.
const mock = "http://localhost:8154";

/** The mock's address for an RTL+ address. */
export function mockRtlUrl(rtlUrl: string): string {
  const { pathname, search } = new URL(rtlUrl);
  return `${mock}${pathname}${search}`;
}

/** The poster the mock's image host serves for a program. */
export async function rtlPoster(programId: number): Promise<Buffer> {
  const response = await fetch(`${mock}/v2/images/${programId}/raw`);
  if (!response.ok) throw new Error(`Mock RTL+ poster ${programId}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Forgets the requests the mock has seen. */
export async function resetRtl(): Promise<void> {
  const response = await fetch(`${mock}/reset`, { method: "POST" });
  if (!response.ok) throw new Error(`Mock RTL+ reset failed: ${response.status}`);
}

/** The subtitle segments requested since the last reset. */
export async function rtlSegmentRequests(): Promise<string[]> {
  const response = await fetch(`${mock}/requests`);
  const paths = (await response.json()) as string[];
  return paths.filter((path) => path.includes("/textstream_"));
}

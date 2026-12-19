// Node only: the mock RTL+ in the test pod, which the extension tests route
// https://plus.rtl.de to.
const mock = "http://localhost:8154";

/** The mock's address for an RTL+ address. */
export function mockRtlUrl(rtlUrl: string): string {
  const { pathname, search } = new URL(rtlUrl);
  return `${mock}${pathname}${search}`;
}

/** Forgets the requests the mock has seen. */
export async function resetRtl(): Promise<void> {
  const response = await fetch(`${mock}/reset`, { method: "POST" });
  if (!response.ok) throw new Error(`Mock RTL+ reset failed: ${response.status}`);
}

/** The subtitle segments requested since the last reset, by the player page or the extension. */
export async function rtlSegmentRequests(): Promise<string[]> {
  const response = await fetch(`${mock}/requests`);
  const paths = (await response.json()) as string[];
  return paths.filter((path) => path.includes("/textstream_"));
}

// Node only: the mock RTL+ in the test pod, which the extension tests route
// https://plus.rtl.de to.
const mock = "http://localhost:8154";

/** The mock's address for an RTL+ address. */
export function mockRtlUrl(rtlUrl: string): string {
  const { pathname, search } = new URL(rtlUrl);
  return `${mock}${pathname}${search}`;
}

/**
 * An address on the mock's RTL+ image host, which serves HTTPS inside the pod
 * and is the server's POSTER_HOST there. `/images/<name>.png` is a PNG that
 * differs by name, `/images/html-page.jpg` an HTML page and
 * `/images/unavailable.jpg` an error.
 */
export function rtlImageUrl(path: string): string {
  return `https://localhost:8155${path}`;
}

/** The bytes the mock's image host serves at a path, read over plain HTTP from the host. */
export async function rtlImage(path: string): Promise<Buffer> {
  const response = await fetch(`${mock}${path}`);
  if (!response.ok) throw new Error(`Mock RTL+ image ${path}: ${response.status}`);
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

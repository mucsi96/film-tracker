// Node only: the mock Learn Language in the test pod, which the server asks for the known lemmas and
// for the source groups ("German" and "Swiss German") and card types Settings offers.
import { pod } from "./pod.ts";

const mock = pod.learnLanguageUrl;

async function control(path: string, body?: unknown): Promise<void> {
  const response = await fetch(`${mock}${path}`, {
    method: "POST",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Mock Learn Language ${path} failed: ${response.status}`);
}

/** Knows no lemmas, answers normally and forgets the last request. */
export function resetLearnLanguage(): Promise<void> {
  return control("/reset");
}

/** The lowercase lemmas Learn Language knows from now on. */
export function setKnownLemmas(lemmas: string[]): Promise<void> {
  return control("/lemmas", { lemmas });
}

/** Makes every known-lemmas and word-sources request fail with a server error. */
export function makeLearnLanguageFail(): Promise<void> {
  return control("/mode", { mode: "failing" });
}

/** The query string of the server's last known-lemmas request, without `?`; `null` before any. */
export async function lastKnownLemmasQuery(): Promise<string | null> {
  const response = await fetch(`${mock}/last-query`);
  if (!response.ok) throw new Error(`Mock Learn Language /last-query failed: ${response.status}`);
  return ((await response.json()) as { query: string | null }).query;
}

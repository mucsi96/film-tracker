// Node only: the mock TMDB in the test pod, which the server calls for the cast.
import { pod } from "./pod.ts";

const mock = pod.tmdbUrl;

async function control(path: string, body?: unknown): Promise<void> {
  const response = await fetch(`${mock}${path}`, {
    method: "POST",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Mock TMDB ${path} failed: ${response.status}`);
}

/** Answers normally again, with every film's original cast. */
export function resetTmdb(): Promise<void> {
  return control("/reset");
}

/** Makes every TMDB request fail with a server error. */
export function makeTmdbFail(): Promise<void> {
  return control("/mode", { mode: "failing" });
}

/** Makes TMDB answer only after the API's 10 s budget for the lookup. */
export function makeTmdbSlow(): Promise<void> {
  return control("/mode", { mode: "slow" });
}

/** Gives the TMDB movie with this title a different top 5, as a later TMDB edit might. */
export function changeTmdbCast(title: string): Promise<void> {
  return control("/change-cast", { title });
}

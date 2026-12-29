// Node only: the mock OpenAI in the test pod, which the server asks for the words of a capture's
// sentences. Unless a test gives it a sentence's words, it answers them as written, in lowercase.
import { pod } from "./pod.ts";

const mock = pod.openaiUrl;

async function control(path: string, body?: unknown): Promise<void> {
  const response = await fetch(`${mock}${path}`, {
    method: "POST",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Mock OpenAI ${path} failed: ${response.status}`);
}

/** Answers normally, knows no sentence's words and forgets the requests it got. */
export function resetOpenai(): Promise<void> {
  return control("/reset");
}

/** The words it answers for each of these sentences from now on. */
export function setSentenceWords(words: Record<string, string[]>): Promise<void> {
  return control("/words", { words });
}

/** Makes every request fail with a server error. */
export function makeOpenaiFail(): Promise<void> {
  return control("/mode", { mode: "failing" });
}

/** Makes OpenAI answer only after the API's 20 s budget for a film. */
export function makeOpenaiSlow(): Promise<void> {
  return control("/mode", { mode: "slow" });
}

/** Leaves the last sentence out of the next answer only. */
export function makeOpenaiSkipSentence(): Promise<void> {
  return control("/skip-sentence");
}

/** What the server sends to OpenAI's Responses API. */
export type OpenaiRequest = { input: string; store: boolean };

/** Every request since the reset, in the order they arrived. */
export async function openaiRequests(): Promise<OpenaiRequest[]> {
  const response = await fetch(`${mock}/requests`);
  if (!response.ok) throw new Error(`Mock OpenAI /requests failed: ${response.status}`);
  return ((await response.json()) as { requests: OpenaiRequest[] }).requests;
}

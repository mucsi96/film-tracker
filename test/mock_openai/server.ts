// Mock of OpenAI's Responses API, which the server asks for the words of subtitle sentences: numbered
// sentences in, one line of words per sentence out. For a sentence a test has given words for, it
// answers those. For any other it answers the words as written, in lowercase. Control endpoints give
// it words, make it fail, answer too late or leave out a sentence once, and tell which requests it
// got; `POST /reset` undoes them.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

/** The key the test pod gives the API in OPENAI_API_KEY. */
const API_KEY = "test-openai-key";

/** Answers normally, with a server error, or only after the API's 20 s budget. */
type Mode = "normal" | "failing" | "slow";
let mode: Mode = "normal";
let givenWords = new Map<string, string[]>();
let skipsSentence = false;
let requests: unknown[] = [];

const SLOW_MS = 22_000;

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  if (request.method === "GET" && pathname === "/health") return send(response, 200, { status: "ok" });
  if (request.method === "GET" && pathname === "/requests") return send(response, 200, { requests });
  if (request.method !== "POST") return send(response, 405, { error: { message: "Method not allowed" } });

  if (pathname === "/reset") {
    mode = "normal";
    givenWords = new Map();
    skipsSentence = false;
    requests = [];
    return send(response, 204);
  }
  if (pathname === "/mode") {
    const body = JSON.parse(await text(request)) as { mode: Mode };
    if (!["normal", "failing", "slow"].includes(body.mode)) return send(response, 400, { error: "Unknown mode" });
    mode = body.mode;
    return send(response, 204);
  }
  if (pathname === "/words") {
    const { words } = JSON.parse(await text(request)) as { words: Record<string, string[]> };
    givenWords = new Map(Object.entries(words));
    return send(response, 204);
  }
  if (pathname === "/skip-sentence") {
    skipsSentence = true;
    return send(response, 204);
  }

  if (pathname !== "/v1/responses") return send(response, 404, { error: { message: "Not found" } });
  if (request.headers.authorization !== `Bearer ${API_KEY}`) {
    return send(response, 401, { error: { message: "Incorrect API key provided" } });
  }
  const body = JSON.parse(await text(request)) as { input: string };
  requests.push(body);
  if (mode === "failing") return send(response, 500, { error: { message: "Internal error" } });
  if (mode === "slow") await new Promise((resolve) => setTimeout(resolve, SLOW_MS));

  const lines = body.input.split("\n").map(answerLine);
  if (skipsSentence) {
    skipsSentence = false;
    lines.pop();
  }
  send(response, 200, {
    status: "completed",
    output: [
      { type: "reasoning", summary: [] },
      { type: "message", role: "assistant", content: [{ type: "output_text", text: lines.join("\n") }] },
    ],
  });
});

/** The answer for an input line, such as `12: haben du zeit` for `12: Hast du Zeit?`. */
function answerLine(line: string): string {
  const [, number, sentence] = /^(\d+): (.*)$/.exec(line) ?? [];
  if (number === undefined) throw new Error("The input has a line without a sentence number");
  const words = givenWords.get(sentence) ?? sentence.toLowerCase().match(/\p{L}+/gu) ?? [];
  return `${number}: ${words.join(" ")}`;
}

async function text(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

function send(response: ServerResponse, status: number, body?: unknown): void {
  if (response.destroyed) return;
  response.writeHead(status, body === undefined ? {} : { "content-type": "application/json" });
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

// test-pod.yaml sets the in-pod port.
const port = Number(process.env.PORT);
server.listen(port, () => console.log(`Mock OpenAI listening on port ${port}`));

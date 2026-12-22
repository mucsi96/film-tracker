// Mock of Learn Language's internal endpoints the API calls: the lemmas the owner knows, and the
// source groups and card types Settings offers, here the fixed groups "German" (`german`) and "Swiss
// German" (`swiss`). Like Learn Language, known-lemmas requires at least one `groupId` and a `cardType`. It records the query string of the
// last request, so a test can check which groups and card type the API asked for. Control endpoints
// set the known lemmas and make both endpoints fail; `POST /reset` brings back an empty list, normal answers
// and no recorded query.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

let lemmas: string[] = [];
let failing = false;
let lastQuery: string | null = null;

const wordSources = {
  sourceGroups: [
    { id: "german", name: "German" },
    { id: "swiss", name: "Swiss German" },
  ],
  cardTypes: ["VOCABULARY", "SPEECH", "GRAMMAR", "SIMPLE"],
};

const server = createServer(async (request, response) => {
  const { pathname, searchParams, search } = new URL(request.url ?? "/", "http://localhost");
  if (request.method === "GET" && pathname === "/health") return send(response, 200, { status: "ok" });
  if (request.method === "POST" && pathname === "/reset") {
    lemmas = [];
    failing = false;
    lastQuery = null;
    return send(response, 204);
  }
  if (request.method === "POST" && pathname === "/lemmas") {
    lemmas = (JSON.parse(await text(request)) as { lemmas: string[] }).lemmas;
    return send(response, 204);
  }
  if (request.method === "POST" && pathname === "/mode") {
    const { mode } = JSON.parse(await text(request)) as { mode: string };
    if (!["normal", "failing"].includes(mode)) return send(response, 400, { error: "Unknown mode" });
    failing = mode === "failing";
    return send(response, 204);
  }
  if (request.method === "GET" && pathname === "/last-query") return send(response, 200, { query: lastQuery });

  if (request.method === "GET" && pathname === "/internal/known-lemmas") {
    lastQuery = search.slice(1);
    if (searchParams.getAll("groupId").length === 0 || !searchParams.get("cardType")) {
      return send(response, 400, { error: "groupId and cardType are required" });
    }
    if (failing) return send(response, 500, { error: "Internal Server Error" });
    return send(response, 200, { lemmas });
  }
  if (request.method === "GET" && pathname === "/internal/word-sources") {
    if (failing) return send(response, 500, { error: "Internal Server Error" });
    return send(response, 200, wordSources);
  }
  send(response, 404, { error: "Not Found" });
});

async function text(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

function send(response: ServerResponse, status: number, body?: unknown): void {
  response.writeHead(status, body === undefined ? {} : { "content-type": "application/json" });
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

// test-pod.yaml sets the in-pod port.
const port = Number(process.env.PORT);
server.listen(port, () => console.log(`Mock Learn Language listening on port ${port}`));

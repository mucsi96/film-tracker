// Mock of the two TMDB endpoints the API calls: movie search and a movie's credits. Like TMDB, its
// search finds every movie whose title contains the query, and `year` keeps only that year. Its
// movies cover each way the API picks among results: an equal title, two equal titles from
// different years, a movie dated in another year than RTL+ gives, a first result with another
// title from a close and from a distant year, a movie found only by the part of the title before
// " - ", two films sharing an actor, and the mock RTL+ film "Der Wintergarten" the extension tests
// capture. Any other title finds nothing. Control endpoints make it
// fail, answer too late, or give a film a new cast; `POST /reset` undoes them.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

/** The key the test pod gives the API in TMDB_API_KEY. */
const API_KEY = "test-tmdb-key";

type CastMember = { id: number; name: string; order: number };
/** `title` is the German title, which the API searches with `de-DE`. */
type Movie = { id: number; title: string; originalTitle?: string; year: number; cast: CastMember[] };

const bruceWillis = { id: 62, name: "Bruce Willis" };

/** Cast members are listed out of billing order, and there are more than five, as on TMDB. */
const movies: Movie[] = [
  {
    id: 2207,
    title: "16 Blocks",
    year: 2006,
    cast: [
      { id: 4238, name: "Anna Beispiel", order: 1 },
      { ...bruceWillis, order: 0 },
      { id: 4239, name: "Ben Muster", order: 2 },
      { id: 4240, name: "Clara Probe", order: 3 },
      { id: 4241, name: "Eva Platzhalter", order: 5 },
      { id: 4242, name: "David Vorlage", order: 4 },
    ],
  },
  {
    id: 562,
    title: "Stirb langsam",
    originalTitle: "Die Hard",
    year: 1988,
    cast: [
      { ...bruceWillis, order: 0 },
      { id: 4, name: "Felix Entwurf", order: 1 },
      { id: 5, name: "Greta Skizze", order: 2 },
      { id: 6, name: "Hanna Modell", order: 3 },
      { id: 7, name: "Ida Schablone", order: 4 },
    ],
  },
  {
    id: 1027,
    title: "The Royal Nanny",
    year: 2022,
    cast: [
      { id: 11, name: "Jana Rolle", order: 0 },
      { id: 12, name: "Karl Figur", order: 1 },
    ],
  },
  // The mock RTL+ film the extension tests capture.
  {
    id: 900001,
    title: "Der Wintergarten",
    year: 2024,
    cast: [
      { id: 9002, name: "Rosa Gärtner", order: 1 },
      { id: 9001, name: "Lotte Winter", order: 0 },
      { id: 9003, name: "Paul Gießkanne", order: 2 },
      { id: 9006, name: "Erik Statist", order: 5 },
      { id: 9004, name: "Mia Glashaus", order: 3 },
      { id: 9005, name: "Jonas Beet", order: 4 },
    ],
  },
  // Two movies with the same title: the API picks the one nearest the film's year.
  { id: 1885, title: "Karate Kid", year: 1984, cast: [{ id: 31, name: "Lena Früher", order: 0 }] },
  { id: 38575, title: "Karate Kid", year: 2010, cast: [{ id: 32, name: "Moritz Später", order: 0 }] },
  // RTL+ gives this film 2018.
  { id: 315588, title: "Traumfrauen", year: 2015, cast: [{ id: 41, name: "Nora Traum", order: 0 }] },
  // The first result for "Wach auf, es ist Weihnachten!" (2022 on RTL+), a year apart.
  {
    id: 1182573,
    title: "Angelo! - Wach auf, es ist Weihnachten!",
    originalTitle: "Angelo - Réveille-toi ! C'est Noël",
    year: 2021,
    cast: [{ id: 51, name: "Otto Stimme", order: 0 }],
  },
  // The only result for "Nachtzug" (2021 on RTL+), eight years apart: not the film.
  { id: 152259, title: "Der Nachtzug nach Lissabon", year: 2013, cast: [{ id: 61, name: "Paula Reise", order: 0 }] },
];

/** The cast a film gets after `POST /change-cast`: five other actors. */
const newCast: CastMember[] = [
  { id: 21, name: "Neue Darstellerin", order: 0 },
  { id: 22, name: "Zweiter Darsteller", order: 1 },
  { id: 23, name: "Dritte Darstellerin", order: 2 },
  { id: 24, name: "Vierter Darsteller", order: 3 },
  { id: 25, name: "Fünfte Darstellerin", order: 4 },
];

/** Answers normally, with a server error, or only after the API's 10 s budget. */
type Mode = "normal" | "failing" | "slow";
let mode: Mode = "normal";
let changedCasts = new Set<number>();

const SLOW_MS = 12_000;
const CREDITS = /^\/3\/movie\/(\d+)\/credits$/;

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  const { pathname, searchParams } = url;
  if (request.method === "GET" && pathname === "/health") return send(response, 200, { status: "ok" });
  if (request.method === "POST" && pathname === "/reset") {
    mode = "normal";
    changedCasts = new Set();
    return send(response, 204);
  }
  if (request.method === "POST" && pathname === "/mode") {
    const body = JSON.parse(await text(request)) as { mode: Mode };
    if (!["normal", "failing", "slow"].includes(body.mode)) return send(response, 400, { error: "Unknown mode" });
    mode = body.mode;
    return send(response, 204);
  }
  if (request.method === "POST" && pathname === "/change-cast") {
    const { title } = JSON.parse(await text(request)) as { title: string };
    const movie = movies.find((candidate) => candidate.title === title);
    if (!movie) return send(response, 404, { error: "No such movie" });
    changedCasts.add(movie.id);
    return send(response, 204);
  }

  if (request.method !== "GET") return send(response, 405, { status_message: "Method not allowed" });
  if (searchParams.get("api_key") !== API_KEY) {
    return send(response, 401, { status_code: 7, status_message: "Invalid API key" });
  }
  if (mode === "failing") return send(response, 500, { status_message: "Internal error" });
  if (mode === "slow") await new Promise((resolve) => setTimeout(resolve, SLOW_MS));

  if (pathname === "/3/search/movie") {
    // The API searches German titles; without the language the mock answers nothing.
    const german = searchParams.get("language") === "de-DE";
    const query = searchParams.get("query")?.toLowerCase() ?? "";
    const year = searchParams.get("year");
    const results = (german ? movies : [])
      .filter((movie) => [movie.title, movie.originalTitle ?? movie.title].some((t) => t.toLowerCase().includes(query)))
      .filter((movie) => year === null || movie.year === Number(year))
      .map(({ id, title, originalTitle, year }) => ({
        id,
        title,
        original_title: originalTitle ?? title,
        release_date: `${year}-06-01`,
      }));
    return send(response, 200, { page: 1, results, total_results: results.length });
  }
  const movieId = Number(CREDITS.exec(pathname)?.[1]);
  const movie = movies.find((candidate) => candidate.id === movieId);
  if (movie) {
    return send(response, 200, { id: movie.id, cast: changedCasts.has(movie.id) ? newCast : movie.cast });
  }
  send(response, 404, { status_code: 34, status_message: "The resource you requested could not be found." });
});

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
server.listen(port, () => console.log(`Mock TMDB listening on port ${port}`));

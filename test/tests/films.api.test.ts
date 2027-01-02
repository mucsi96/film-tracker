import { generateKeyPairSync, sign } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { jpegBytes } from "../capture.ts";
import { createExtensionKey, createFilm, setLearnLanguageSettings } from "../db.ts";
import { lastKnownLemmasQuery, makeLearnLanguageFail, setKnownLemmas } from "../learn-language.ts";
import { pod } from "../pod.ts";

const api = `${pod.baseUrl}/api`;
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

function get(
  path: string,
  authorization: string | null = `Bearer ${token}`,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(`${api}${path}`, { headers: { ...headers, ...(authorization ? { authorization } : {}) } });
}

// API tests cover only what the UI cannot show: the response body and the
// server's own token checks (the UI tests stand in for the gateway).
describe("film list", () => {
  test("never contains subtitle sentences", async () => {
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      sentences: ["Die Angst tötet das Bewusstsein.", "Ich werde mich meiner Angst stellen."],
    });

    const body = await (await get("/films")).text();

    expect(body).toContain("Dune");
    expect(body).not.toContain("Angst");
  });

  test("Counts in the list response", async () => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german", "swiss"], cardType: "VOCABULARY" });
    await setKnownLemmas(["ich", "gehen", "haus", "sich freuen"]);
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      rtlUrl: "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002",
      lemmas: { ich: 300, gehen: 20, haus: 2, königreich: 1 },
    });

    const [film] = await (await get("/films")).json();

    expect(film).toMatchObject({
      rtlUrl: "https://plus.rtl.de/video-tv/filme/dune-p_1001",
      wordCount: 4,
      knownWordCount: 3,
    });
    expect(await lastKnownLemmasQuery()).toBe("groupId=german&groupId=swiss&cardType=VOCABULARY");
  });

  test("Learn Language fails", async () => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(["ich"]);
    await makeLearnLanguageFail();
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { ich: 300, gehen: 20 } });

    const response = await get("/films");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject([{ title: "Dune", wordCount: 2, knownWordCount: null }]);
  });

  test("No source group chosen", async () => {
    await setKnownLemmas(["ich"]);
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { ich: 300, gehen: 20 } });

    const [film] = await (await get("/films")).json();

    expect(film).toMatchObject({ wordCount: 2, knownWordCount: null });
    expect(await lastKnownLemmasQuery()).toBeNull();
  });

  test("carries no word counts for a film without lemmas", async () => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(["ich"]);
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    const [film] = await (await get("/films")).json();

    expect(film).toMatchObject({ wordCount: null, knownWordCount: null });
  });

  test("Watched and unwatched films in the response", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2027-01-01T20:00:00Z" });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    const films = await (await get("/films")).json();

    expect(films).toMatchObject([
      { title: "Heidi", watchedAt: null },
      { title: "Dune", watchedAt: "2027-01-01T20:00:00Z" },
    ]);
  });

  test("Film being watched in the response", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watching: true });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    const films = await (await get("/films")).json();

    expect(films).toMatchObject([
      { title: "Heidi", watching: false, watchedAt: null },
      { title: "Dune", watching: true, watchedAt: null },
    ]);
  });

  // The UI offers only the sorts the server knows.
  test("rejects an unknown sort as a bad request", async () => {
    expect((await get("/films?sort=rating")).status).toBe(400);
  });

  // An address from before the language level was removed is read by the
  // client, which drops the sort (films.ui.test.ts).
  test("Removed difficulty sort", async () => {
    expect((await get("/films?sort=easiest")).status).toBe(400);
    expect((await get("/films?sort=hardest")).status).toBe(400);
  });

  // Both show "33% known" in the UI, so only the API tells their order apart.
  test("The share is compared exactly", async () => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { wort0: 1, sand: 1, wurm: 1 } });
    await createFilm({
      title: "Heidi",
      year: 2015,
      genres: ["Familie"],
      lemmas: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`wort${i}`, 1])),
    });
    await setKnownLemmas(Array.from({ length: 33 }, (_, i) => `wort${i}`));

    const films = await (await get("/films?sort=mostKnown")).json();

    expect(films).toMatchObject([
      { title: "Dune", wordCount: 3, knownWordCount: 1 },
      { title: "Heidi", wordCount: 100, knownWordCount: 33 },
    ]);
  });

  // The UI cannot tell this order from the default when the share is missing.
  test.each(["mostKnown", "leastKnown"])("Learn Language cannot be reached, sorted %s", async (sort) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await makeLearnLanguageFail();
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { ich: 1, gehen: 1 } });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], lemmas: { ich: 1 } });

    const films: { title: string }[] = await (await get(`/films?sort=${sort}`)).json();

    expect(films.map(({ title }) => title)).toEqual(["16 Blocks", "Heidi", "Dune"]);
  });

  // The UI's year inputs only take numbers.
  test("rejects a year that is not a number as a bad request", async () => {
    expect((await get("/films?from=twenty")).status).toBe(400);
  });
});

// The extension's badges show the counts. Here: that it gets nothing else, and
// who may ask.
describe("shares for the extension", () => {
  const getShares = (authorization: string | null = "Bearer valid-key") => get("/extension/films", authorization);

  beforeEach(async () => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(["ich", "gehen", "haus"]);
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      programId: 277130,
      description: "Ein Wüstenplanet.",
      lemmas: { ich: 300, gehen: 20, haus: 2, königreich: 1 },
    });
  });

  test("Counts for a saved film", async () => {
    const response = await getShares();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { programId: 277130, wordCount: 4, knownWordCount: 3, watched: false, watching: false },
    ]);
  });

  test("Watched film", async () => {
    await createFilm({
      title: "Heidi",
      year: 2015,
      genres: ["Familie"],
      programId: 277131,
      watchedAt: "2026-12-31T20:00:00Z",
    });

    const response = await getShares();

    expect(response.status).toBe(200);
    expect(await response.json()).toContainEqual({
      programId: 277131,
      wordCount: null,
      knownWordCount: null,
      watched: true,
      watching: false,
    });
  });

  test("Film being watched", async () => {
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"], programId: 277131, watching: true });

    const response = await getShares();

    expect(response.status).toBe(200);
    expect(await response.json()).toContainEqual({
      programId: 277131,
      wordCount: null,
      knownWordCount: null,
      watched: false,
      watching: true,
    });
  });

  test("Learn Language fails", async () => {
    await makeLearnLanguageFail();

    const response = await getShares();

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject([{ programId: 277130, wordCount: 4, knownWordCount: null }]);
  });

  test("No valid extension key", async () => {
    const { id } = await createExtensionKey({ name: "Laptop", key: "revoked-key", createdAt: "2026-12-10T09:30:00Z" });
    const revoke = await fetch(`${api}/extension-keys/${id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(revoke.status).toBe(204);

    for (const authorization of [null, "Bearer revoked-key", `Bearer ${token}`]) {
      const response = await getShares(authorization);

      expect({ status: response.status, body: await response.json() }).toEqual({
        status: 401,
        body: { error: "Unauthorized" },
      });
    }
  });
});

// The list shows the poster (films.ui.test.ts). Here: how it is served.
describe("poster", () => {
  async function posterUrl(): Promise<string> {
    const [film] = (await (await get("/films")).json()) as { posterUrl: string | null }[];
    if (!film.posterUrl) throw new Error("The film has no poster URL");
    return film.posterUrl;
  }

  test("is served as a JPEG with immutable caching, at a URL versioned by its content", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], poster: jpegBytes("dune") });
    const url = await posterUrl();

    const response = await fetch(new URL(url, api), { headers: { authorization: `Bearer ${token}` } });

    expect(url).toMatch(/^\/api\/films\/[0-9a-f-]{36}\/poster\?v=[0-9a-f]{16}$/);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(Buffer.from(await response.arrayBuffer()).equals(jpegBytes("dune"))).toBe(true);
  });

  test("is rejected without a token", async () => {
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], poster: jpegBytes("dune") });

    expect((await get(`/films/${id}/poster`, null)).status).toBe(401);
  });
});

// The details offer the download (films.ui.test.ts). Here: the file itself
// and the refusals, which the UI never requests.
describe("unknown words", () => {
  const setUpLearnLanguage = () => setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });

  test("Sorted unknown words", async () => {
    await setUpLearnLanguage();
    await setKnownLemmas(["gehen"]);
    const { id } = await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      lemmas: { zeit: 3, ähnlich: 1, abend: 5, gehen: 2 },
    });

    const response = await get(`/films/${id}/unknown-words.csv`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(await response.text()).toBe("lemma,occurrences\nabend,5\nähnlich,1\nzeit,3\n");
  });

  test("is an attachment named after the film", async () => {
    await setUpLearnLanguage();
    const { id } = await createFilm({ title: "Die Fälscher: Teil 1", year: 2007, genres: ["Drama"] });

    const response = await get(`/films/${id}/unknown-words.csv`);

    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="unknown-words.csv"; filename*=UTF-8''Die%20F%C3%A4lscher%3A%20Teil%201%20-%20unknown%20words.csv`,
    );
  });

  test("Every word known", async () => {
    await setUpLearnLanguage();
    await setKnownLemmas(["zeit", "abend"]);
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3, abend: 5 } });

    expect(await (await get(`/films/${id}/unknown-words.csv`)).text()).toBe("lemma,occurrences\n");
  });

  test("Film without lemmas", async () => {
    await setUpLearnLanguage();
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    expect(await (await get(`/films/${id}/unknown-words.csv`)).text()).toBe("lemma,occurrences\n");
  });

  test("Unknown film", async () => {
    await setUpLearnLanguage();

    const response = await get("/films/00000000-0000-4000-8000-000000000000/unknown-words.csv");

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 404,
      body: { error: "Not found" },
    });
  });

  test("No source group chosen", async () => {
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3 } });

    const response = await get(`/films/${id}/unknown-words.csv`);

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 409,
      body: { error: "Choose Learn Language source groups in Settings" },
    });
    expect(await lastKnownLemmasQuery()).toBeNull();
  });

  test("Learn Language cannot be reached", async () => {
    await setUpLearnLanguage();
    await makeLearnLanguageFail();
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3 } });

    const response = await get(`/films/${id}/unknown-words.csv`);

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 503,
      body: { error: "Service unavailable" },
    });
  });

  test("Request with an extension key is rejected", async () => {
    await setUpLearnLanguage();
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });
    const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3 } });

    expect((await get(`/films/${id}/unknown-words.csv`, "Bearer valid-key")).status).toBe(401);
  });
});

describe("sign-in", () => {
  test.each(["/films", "/genres"])("rejects %s without a token", async (path) => {
    expect((await get(path, null)).status).toBe(401);
  });

  test("rejects a token that is not a JWT", async () => {
    expect((await get("/films", "Bearer cTX2xn5u3Wq1y0bFq9Jx4Yh3mZp0aLkR8sV7dE6wGc4")).status).toBe(401);
  });

  test("rejects a token whose claims were changed", async () => {
    const [header, payload, signature] = token.split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    const changed = Buffer.from(JSON.stringify({ ...claims, sub: "someone-else" })).toString("base64url");

    expect((await get("/films", `Bearer ${header}.${changed}.${signature}`)).status).toBe(401);
  });

  test("rejects a token naming a signing key the issuer never published", async () => {
    const [header, payload, signature] = token.split(".");
    const fields = JSON.parse(Buffer.from(header, "base64url").toString());
    const changed = Buffer.from(JSON.stringify({ ...fields, kid: "unknown-key" })).toString("base64url");

    expect((await get("/films", `Bearer ${changed}.${payload}.${signature}`)).status).toBe(401);
  });

  test("rejects a token signed with another key", async () => {
    const [header, payload] = token.split(".");
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const signature = sign("sha256", Buffer.from(`${header}.${payload}`), privateKey).toString("base64url");

    expect((await get("/films", `Bearer ${header}.${payload}.${signature}`)).status).toBe(401);
  });
});

// The gateway session rides along on any request the browser sends, so the
// server itself tells requests from the app apart by their Fetch Metadata.
describe("cross-site requests", () => {
  const fetchedBy = (site: string) => ({
    "sec-fetch-site": site,
    "sec-fetch-mode": "cors",
    "sec-fetch-dest": "empty",
  });

  test("are rejected", async () => {
    expect((await get("/films", undefined, fetchedBy("cross-site"))).status).toBe(403);
  });

  test("from a sibling subdomain are rejected", async () => {
    expect((await get("/films", undefined, fetchedBy("same-site"))).status).toBe(403);
  });
});

import { generateKeyPairSync, sign } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { createFilm, createGenre } from "../db.ts";

const api = "http://localhost:8150/api";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

function get(path: string, authorization: string | null = `Bearer ${token}`): Promise<Response> {
  return fetch(`${api}${path}`, { headers: authorization ? { authorization } : {} });
}

async function getJson(path: string): Promise<unknown> {
  const response = await get(path);
  expect(response.status).toBe(200);
  return response.json();
}

async function titles(path: string): Promise<string[]> {
  const films = (await getJson(path)) as { title: string }[];
  return films.map(({ title }) => title);
}

describe("film list", () => {
  test("lists films most recently captured first, with genres and cast in order", async () => {
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction", "Action"],
      cast: ["Timothée Chalamet", "Rebecca Ferguson"],
      description: "Paul Atreides reist nach Arrakis.",
      durationSeconds: 9300,
    });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    expect(await getJson("/films")).toEqual([
      {
        id: expect.any(String),
        title: "16 Blocks",
        year: 2006,
        description: null,
        durationSeconds: null,
        genres: ["Action"],
        cast: [],
      },
      {
        id: expect.any(String),
        title: "Dune",
        year: 2021,
        description: "Paul Atreides reist nach Arrakis.",
        durationSeconds: 9300,
        genres: ["Science Fiction", "Action"],
        cast: ["Timothée Chalamet", "Rebecca Ferguson"],
      },
    ]);
  });

  test("is empty when no film has been captured", async () => {
    expect(await getJson("/films")).toEqual([]);
  });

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
});

describe("search", () => {
  test("matches the title case-insensitively", async () => {
    await createFilm({ title: "The Royal Nanny - Ein königlicher Geheimauftrag", year: 2022, genres: ["Romantik"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    expect(await titles("/films?q=royal")).toEqual(["The Royal Nanny - Ein königlicher Geheimauftrag"]);
  });

  test("matches an actor's name", async () => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], cast: ["Bruce Willis", "Mos Def"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], cast: ["Zendaya"] });

    expect(await titles("/films?q=willis")).toEqual(["16 Blocks"]);
  });

  test("matches the description", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], description: "Ein Wüstenplanet." });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], description: "Ein Zeuge in New York." });

    expect(await titles("/films?q=WÜSTEN")).toEqual(["Dune"]);
  });

  test("treats wildcard characters as plain text", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "100% Wolf", year: 2020, genres: ["Animation"] });

    expect(await titles("/films?q=_")).toEqual([]);
    expect(await titles("/films?q=0%25")).toEqual(["100% Wolf"]);
  });

  test("returns nothing when no film matches", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    expect(await getJson("/films?q=titanic")).toEqual([]);
  });
});

describe("genre filter", () => {
  test("lists only films with the genre", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "The Royal Nanny", year: 2022, genres: ["Romantik"] });

    expect(await titles("/films?genre=Action")).toEqual(["Dune"]);
  });

  test("combines with the search text", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });
    await createFilm({ title: "Dune - Der Wüstenplanet", year: 1984, genres: ["Science Fiction"] });

    expect(await titles("/films?genre=Action&q=dune")).toEqual(["Dune"]);
  });

  test("offers the genres of captured films, sorted", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "The Royal Nanny", year: 2022, genres: ["Romantik", "Action"] });

    expect(await getJson("/genres")).toEqual(["Action", "Romantik", "Science Fiction"]);
  });

  test("does not offer a genre no film has", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createGenre("Abenteuer");

    expect(await getJson("/genres")).toEqual(["Science Fiction"]);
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

  test("rejects a token signed with another key", async () => {
    const [header, payload] = token.split(".");
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const signature = sign("sha256", Buffer.from(`${header}.${payload}`), privateKey).toString("base64url");

    expect((await get("/films", `Bearer ${header}.${payload}.${signature}`)).status).toBe(401);
  });
});

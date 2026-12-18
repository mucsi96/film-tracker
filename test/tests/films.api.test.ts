import { generateKeyPairSync, sign } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { createFilm } from "../db.ts";

const api = "http://localhost:8150/api";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

function get(path: string, authorization: string | null = `Bearer ${token}`): Promise<Response> {
  return fetch(`${api}${path}`, { headers: authorization ? { authorization } : {} });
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

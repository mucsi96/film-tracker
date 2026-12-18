import { createHash } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { getStoredExtensionKeys } from "../db.ts";

const api = "http://localhost:8150/api";
let token: string;
let csrfToken: string;

beforeAll(async () => {
  token = await getAccessToken();
  csrfToken = await issuedCsrfToken();
});

type Request = {
  method?: string;
  body?: unknown;
  authorization?: string | null;
  /** The double-submit proof: the cookie and the header carry the same value. */
  csrf?: { cookie?: string; header?: string } | null;
};

function call(path: string, { method = "GET", body, authorization, csrf }: Request = {}): Promise<Response> {
  const headers = new Headers();
  const credentials = authorization === undefined ? `Bearer ${token}` : authorization;
  if (credentials) headers.set("authorization", credentials);
  const proof = csrf === undefined ? { cookie: csrfToken, header: csrfToken } : csrf;
  if (proof?.cookie) headers.set("cookie", `__Host-XSRF-TOKEN=${proof.cookie}`);
  if (proof?.header) headers.set("x-xsrf-token", proof.header);
  if (body !== undefined) headers.set("content-type", "application/json");
  return fetch(`${api}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** The CSRF token the API hands out in a cookie to a caller that has none. */
async function issuedCsrfToken(): Promise<string> {
  const response = await call("/extension-keys", { csrf: null });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("__Host-XSRF-TOKEN="));
  if (!cookie) throw new Error("The API issued no CSRF cookie");
  expect(cookie).toMatch(/; Path=\/; Secure; SameSite=Lax$/);
  return cookie.split(";")[0].split("=")[1];
}

type ExtensionKey = { id: string; name: string; createdAt: string; lastUsedAt: string | null };

async function createKey(name: string): Promise<ExtensionKey & { key: string }> {
  const response = await call("/extension-keys", { method: "POST", body: { name } });
  expect(response.status).toBe(201);
  return response.json();
}

async function listKeys(): Promise<ExtensionKey[]> {
  const response = await call("/extension-keys");
  expect(response.status).toBe(200);
  return response.json();
}

// Moved to `ui` tests when the extension keys page is added (task 4.3).
describe("extension keys", () => {
  test("shows a new key's value once, at creation", async () => {
    const created = await createKey("Windows Chrome");

    expect(created.name).toBe("Windows Chrome");
    expect(Buffer.from(created.key, "base64url")).toHaveLength(32);
    const list = await (await call("/extension-keys")).text();
    expect(list).toContain("Windows Chrome");
    expect(list).not.toContain(created.key);
  });

  test("rejects an empty name", async () => {
    const response = await call("/extension-keys", { method: "POST", body: { name: "  " } });

    expect(response.status).toBe(400);
    expect(await listKeys()).toEqual([]);
  });

  test("lists keys newest first with name, creation and last use", async () => {
    const before = Date.now();
    await createKey("Laptop");
    await createKey("Windows Chrome");

    const keys = await listKeys();

    expect(keys.map(({ name, lastUsedAt }) => ({ name, lastUsedAt }))).toEqual([
      { name: "Windows Chrome", lastUsedAt: null },
      { name: "Laptop", lastUsedAt: null },
    ]);
    for (const { createdAt } of keys) {
      expect(Date.parse(createdAt)).toBeGreaterThanOrEqual(before - 1000);
    }
  });

  test("revokes a key", async () => {
    const laptop = await createKey("Laptop");
    await createKey("Windows Chrome");

    expect((await call(`/extension-keys/${laptop.id}`, { method: "DELETE" })).status).toBe(204);

    expect((await listKeys()).map(({ name }) => name)).toEqual(["Windows Chrome"]);
    expect((await call(`/extension-keys/${laptop.id}`, { method: "DELETE" })).status).toBe(404);
  });
});

describe("stored keys", () => {
  test("hold only the SHA-256 hash of the key value", async () => {
    const { key } = await createKey("Windows Chrome");

    const [stored] = await getStoredExtensionKeys();

    expect(stored.key_hash).toEqual(createHash("sha256").update(key).digest());
    expect(JSON.stringify(stored)).not.toContain(key);
  });
});

describe("key management", () => {
  test.each([
    ["GET", "/extension-keys", undefined],
    ["POST", "/extension-keys", { name: "Another" }],
    ["DELETE", "/extension-keys/{id}", undefined],
  ])("rejects %s %s with an extension key", async (method, path, body) => {
    const { id, key } = await createKey("Windows Chrome");

    const response = await call(path.replace("{id}", id), { method, body, authorization: `Bearer ${key}` });

    expect(response.status).toBe(401);
    expect((await listKeys()).map(({ name }) => name)).toEqual(["Windows Chrome"]);
  });

  test("rejects requests without a token", async () => {
    expect((await call("/extension-keys", { authorization: null })).status).toBe(401);
  });
});

describe("CSRF protection", () => {
  test.each([
    ["no token", null],
    ["no header", { cookie: "aa3c0ac4-71e4-4ac4-8b4f-0d1d1c5dbe36" }],
    ["no cookie", { header: "aa3c0ac4-71e4-4ac4-8b4f-0d1d1c5dbe36" }],
    [
      "a header that differs from the cookie",
      { cookie: "aa3c0ac4-71e4-4ac4-8b4f-0d1d1c5dbe36", header: "5d2bfe7e-5f3e-4d7e-a6bd-0f47b8a3f2a1" },
    ],
  ])("rejects creating a key with %s", async (_, csrf) => {
    const response = await call("/extension-keys", { method: "POST", body: { name: "Laptop" }, csrf });

    expect(response.status).toBe(403);
    expect(await listKeys()).toEqual([]);
  });

  test("rejects revoking a key without a token", async () => {
    const { id } = await createKey("Windows Chrome");

    expect((await call(`/extension-keys/${id}`, { method: "DELETE", csrf: null })).status).toBe(403);
    expect(await listKeys()).toHaveLength(1);
  });
});

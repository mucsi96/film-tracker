import { createHash } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { createExtensionKey, getExtensionKeyRecords } from "../db.ts";

const api = "http://localhost:8150/api";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

type Options = { authorization?: string | null; headers?: Record<string, string>; body?: unknown };

function call(method: string, path: string, options: Options = {}): Promise<Response> {
  const authorization = options.authorization === undefined ? `Bearer ${token}` : options.authorization;
  return fetch(`${api}${path}`, {
    method,
    headers: {
      ...options.headers,
      ...(authorization ? { authorization } : {}),
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function createKey(name: string): Promise<{ id: string; key: string }> {
  const response = await call("POST", "/extension-keys", { body: { name } });
  expect(response.status).toBe(201);
  return response.json();
}

async function listKeys(): Promise<unknown> {
  const response = await call("GET", "/extension-keys");
  expect(response.status).toBe(200);
  return response.json();
}

// Until the "Extension keys" page exists (4.3), these show what the owner
// sees: the key once at creation, the list, and an empty name rejected.
describe("extension keys", () => {
  test("shows a new key once, at creation", async () => {
    const response = await call("POST", "/extension-keys", { body: { name: "Windows Chrome" } });

    expect(response.status).toBe(201);
    const created = await response.json();
    expect(created).toEqual({
      id: expect.any(String),
      name: "Windows Chrome",
      createdAt: expect.any(String),
      lastUsedAt: null,
      key: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    });
    expect(JSON.stringify(await listKeys())).not.toContain(created.key);
  });

  test("rejects an empty name", async () => {
    for (const name of ["", "   "]) {
      expect((await call("POST", "/extension-keys", { body: { name } })).status).toBe(400);
    }
    expect(await listKeys()).toEqual([]);
  });

  test("lists keys with their name, creation and last use, newest first", async () => {
    const laptop = await createExtensionKey({
      name: "Laptop",
      key: "laptop-key",
      createdAt: "2026-11-02T08:00:00Z",
      lastUsedAt: "2026-12-01T19:45:00Z",
    });
    const desktop = await createExtensionKey({
      name: "Windows Chrome",
      key: "desktop-key",
      createdAt: "2026-12-10T09:30:00Z",
    });

    expect(await listKeys()).toEqual([
      { id: desktop.id, name: "Windows Chrome", createdAt: "2026-12-10T09:30:00Z", lastUsedAt: null },
      { id: laptop.id, name: "Laptop", createdAt: "2026-11-02T08:00:00Z", lastUsedAt: "2026-12-01T19:45:00Z" },
    ]);
  });

  test("revokes a key", async () => {
    const laptop = await createExtensionKey({ name: "Laptop", key: "laptop-key", createdAt: "2026-11-02T08:00:00Z" });

    expect((await call("DELETE", `/extension-keys/${laptop.id}`)).status).toBe(204);
    expect(await listKeys()).toEqual([]);
    expect((await call("DELETE", `/extension-keys/${laptop.id}`)).status).toBe(404);
  });
});

describe("stored keys", () => {
  test("hold only the key's SHA-256 hash, never the key", async () => {
    const { key } = await createKey("Windows Chrome");

    const records = await getExtensionKeyRecords();

    expect(records).toEqual([
      {
        name: "Windows Chrome",
        keyHash: createHash("sha256").update(key).digest("hex"),
        record: expect.not.stringContaining(key),
      },
    ]);
  });
});

describe("key management", () => {
  test.each([
    ["GET", "/extension-keys", undefined],
    ["POST", "/extension-keys", { name: "Laptop" }],
    ["DELETE", "/extension-keys/00000000-0000-0000-0000-000000000000", undefined],
  ])("rejects %s %s without a token", async (method, path, body) => {
    expect((await call(method, path, { authorization: null, body })).status).toBe(401);
    expect(await getExtensionKeyRecords()).toEqual([]);
  });

  test("rejects an extension key in place of the sign-in", async () => {
    const { id, key } = await createKey("Windows Chrome");
    const authorization = `Bearer ${key}`;

    expect((await call("GET", "/extension-keys", { authorization })).status).toBe(401);
    expect((await call("POST", "/extension-keys", { authorization, body: { name: "Laptop" } })).status).toBe(401);
    expect((await call("DELETE", `/extension-keys/${id}`, { authorization })).status).toBe(401);
    expect(await getExtensionKeyRecords()).toHaveLength(1);
  });

  test("rejects a cross-site request", async () => {
    const { id } = await createKey("Windows Chrome");
    const headers = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };

    expect((await call("POST", "/extension-keys", { headers, body: { name: "Laptop" } })).status).toBe(403);
    expect((await call("DELETE", `/extension-keys/${id}`, { headers })).status).toBe(403);
    expect(await getExtensionKeyRecords()).toEqual([expect.objectContaining({ name: "Windows Chrome" })]);
  });
});

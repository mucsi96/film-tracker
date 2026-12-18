import { beforeAll, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { createExtensionKey } from "../db.ts";

const api = "http://localhost:8150/api";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

function submitCapture(authorization: string | null, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${api}/extension/films`, {
    method: "POST",
    headers: { ...headers, ...(authorization ? { authorization } : {}) },
  });
}

async function listKeys(): Promise<{ id: string; lastUsedAt: string | null }[]> {
  const response = await fetch(`${api}/extension-keys`, { headers: { authorization: `Bearer ${token}` } });
  expect(response.status).toBe(200);
  return response.json();
}

/** What a client learns from a response: status, auth challenge and body. */
async function outcome(response: Response): Promise<unknown> {
  return {
    status: response.status,
    challenge: response.headers.get("www-authenticate"),
    body: await response.text(),
  };
}

describe("extension endpoints", () => {
  test("accept a valid extension key", async () => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });

    expect((await submitCapture("Bearer valid-key")).status).toBe(204);
  });

  test("record when a key was last used", async () => {
    const { id } = await createExtensionKey({
      name: "Windows Chrome",
      key: "valid-key",
      createdAt: "2026-12-10T09:30:00Z",
      lastUsedAt: "2026-12-11T20:00:00Z",
    });
    const before = Date.now();

    expect((await submitCapture("Bearer valid-key")).status).toBe(204);

    const [key] = await listKeys();
    expect(key.id).toBe(id);
    const lastUsed = Date.parse(key.lastUsedAt ?? "");
    // The server's clock may round to the second.
    expect(lastUsed).toBeGreaterThanOrEqual(before - 1000);
    expect(lastUsed).toBeLessThanOrEqual(Date.now() + 1000);
  });

  test("reject missing, malformed, unknown and revoked keys alike", async () => {
    const { id } = await createExtensionKey({ name: "Laptop", key: "revoked-key", createdAt: "2026-12-10T09:30:00Z" });
    const revoke = await fetch(`${api}/extension-keys/${id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(revoke.status).toBe(204);

    const missing = await outcome(await submitCapture(null));
    expect(missing).toEqual({ status: 401, challenge: "Bearer", body: JSON.stringify({ error: "Unauthorized" }) });
    for (const authorization of [
      "Basic dXNlcjpwYXNzd29yZA==",
      "Bearer",
      "Bearer not a key",
      "Bearer cTX2xn5u3Wq1y0bFq9Jx4Yh3mZp0aLkR8sV7dE6wGc4",
      "Bearer revoked-key",
    ]) {
      expect(await outcome(await submitCapture(authorization)), authorization).toEqual(missing);
    }
  });

  test("reject the owner's sign-in in place of an extension key", async () => {
    expect((await submitCapture(`Bearer ${token}`)).status).toBe(401);
  });

  // The extension sends from its own origin, so the CSRF check must not stop it.
  test("accept a request from another site", async () => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });
    const headers = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };

    expect((await submitCapture("Bearer valid-key", headers)).status).toBe(204);
  });
});

describe("film catalog", () => {
  test("rejects a request with only an extension key", async () => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });

    expect((await fetch(`${api}/films`, { headers: { authorization: "Bearer valid-key" } })).status).toBe(401);
    expect(await listKeys()).toEqual([expect.objectContaining({ lastUsedAt: null })]);
  });
});

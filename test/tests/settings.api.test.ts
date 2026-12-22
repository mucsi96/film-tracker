import { beforeAll, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { createExtensionKey, setLearnLanguageSettings } from "../db.ts";
import { pod } from "../pod.ts";

const api = `${pod.baseUrl}/api`;
const path = "/settings/learn-language";
let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

function call(method: string, body?: unknown, authorization = `Bearer ${token}`): Promise<Response> {
  return fetch(`${api}${path}`, {
    method,
    headers: { authorization, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function saved(): Promise<unknown> {
  return (await call("GET")).json();
}

// The Settings page's Learn Language section shows the saved choice and saves
// changes (settings.ui.test.ts); what it never sends is tested here.
describe("Learn Language settings", () => {
  test("Invalid settings are rejected", async () => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });

    for (const body of [
      { sourceGroupIds: [""], cardType: "VOCABULARY" },
      { sourceGroupIds: ["german", "  "], cardType: "VOCABULARY" },
      { sourceGroupIds: ["swiss"], cardType: " " },
      { sourceGroupIds: ["swiss"] },
    ]) {
      const response = await call("PUT", body);
      expect({ status: response.status, body: await response.json() }).toEqual({
        status: 400,
        body: { error: "Bad request" },
      });
    }
    expect(await saved()).toEqual({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
  });

  test("Request with an extension key is rejected", async () => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });

    expect((await call("GET", undefined, "Bearer valid-key")).status).toBe(401);
    expect(
      (await call("PUT", { sourceGroupIds: ["german"], cardType: "VOCABULARY" }, "Bearer valid-key")).status,
    ).toBe(401);
    expect(await saved()).toEqual({ sourceGroupIds: [], cardType: "VOCABULARY" });
  });
});

describe("Learn Language word sources", () => {
  test("Request with an extension key is rejected", async () => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });

    const response = await fetch(`${api}/learn-language/word-sources`, {
      headers: { authorization: "Bearer valid-key" },
    });

    expect(response.status).toBe(401);
  });
});

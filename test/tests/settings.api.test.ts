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

// The Settings page shows these once it has its Learn Language section; until
// then the API is the only way in.
describe("Learn Language settings", () => {
  test("are the defaults before anything is saved", async () => {
    const response = await call("GET");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sourceGroupIds: [], cardType: "VOCABULARY" });
  });

  test("read back what was saved", async () => {
    const response = await call("PUT", { sourceGroupIds: ["german", "swiss"], cardType: "SPEECH" });

    expect(response.status).toBe(204);
    expect(await saved()).toEqual({ sourceGroupIds: ["german", "swiss"], cardType: "SPEECH" });
  });

  test("replace the earlier choice", async () => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german", "swiss"], cardType: "SPEECH" });

    expect((await call("PUT", { sourceGroupIds: [], cardType: "VOCABULARY" })).status).toBe(204);
    expect(await saved()).toEqual({ sourceGroupIds: [], cardType: "VOCABULARY" });
  });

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

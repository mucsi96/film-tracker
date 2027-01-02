// The `test` every extension test imports: the `fixtures.ts` test, in a
// Chromium that has the built extension loaded and reaches RTL+ and its image
// host through the mock in the pod. The app's pages are signed in as usual.
import { chromium, expect, type BrowserContext, type BrowserContextOptions, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { signIn } from "./auth.ts";
import { test as base } from "./fixtures.ts";
import { mockRtlUrl } from "./rtl.ts";
import { pod } from "./pod.ts";

const run = promisify(execFile);

/** RTL+ and its image host, which the mock in the pod stands in for. */
const rtlHosts = ["plus.rtl.de", "images-fio.rtlde.bedrock.tech"];

/** `npm run build` in extension/ writes it; `scripts/pod_up.sh` runs that. */
const builtExtension = fileURLToPath(new URL("../extension/dist", import.meta.url));

/**
 * A copy of the built extension that already has the host access a person
 * grants in the browser's own UI, which Playwright cannot click: the toolbar
 * click's access to the RTL+ tab (`activeTab`), and Allow on the options
 * page's prompt for the API address, which Chrome then grants without asking.
 */
async function extensionWithHostAccess(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "film-tracker-extension-"));
  await cp(builtExtension, path, { recursive: true });
  const manifestPath = join(path, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.host_permissions = ["https://plus.rtl.de/*", `${pod.baseUrl}/*`];
  await writeFile(manifestPath, JSON.stringify(manifest));
  return path;
}

/** Chromium with the extension loaded, signed in to RTL+ as the owner is: the mock RTL+ answers some pages differently then. */
async function launchWithExtension(
  extensionPath: string,
  options: BrowserContextOptions,
  args: string[] = [],
): Promise<BrowserContext> {
  // The new headless mode of full Chromium, which loads extensions.
  const context = await chromium.launchPersistentContext("", {
    ...options,
    channel: "chromium",
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`, ...args],
  });
  await context.addCookies([
    { name: "rtlplus_session", value: "test", domain: "plus.rtl.de", path: "/", secure: true, sameSite: "Lax" },
  ]);
  return context;
}

export type Extension = {
  optionsUrl: string;
  /** Clicks the extension's toolbar button while `page` is the tab. */
  clickAction(page: Page): Promise<void>;
};

export const test = base.extend<{ extension: Extension }, { extensionPath: string }>({
  extensionPath: [async ({}, use) => use(await extensionWithHostAccess()), { scope: "worker" }],

  context: async ({ extensionPath, baseURL, locale, timezoneId }, use) => {
    const context = await launchWithExtension(extensionPath, { baseURL, locale, timezoneId });
    for (const host of rtlHosts) {
      await context.route(`https://${host}/**`, async (route) => {
        const response = await route.fetch({ url: mockRtlUrl(route.request().url()) });
        await route.fulfill({ response });
      });
    }
    await signIn(context);
    await use(context);
    await context.close();
  },

  extension: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await use({
      optionsUrl: new URL("options.html", worker.url()).href,
      // A test cannot click the browser's toolbar, so it fires the same event
      // with the tab, as Chrome does on a click.
      clickAction: (page) =>
        worker.evaluate(async (url) => {
          const { chrome } = globalThis as unknown as { chrome: ChromeForTests };
          const [tab] = await chrome.tabs.query({ url });
          chrome.action.onClicked.dispatch(tab);
        }, page.url()),
    });
  },
});

/**
 * The same `test` with the browser's HTTP cache on. Playwright turns the cache off in a context
 * with routes, so this one has none: Chromium reaches the mock through an HTTPS server under RTL+'s
 * host names, and the app's pages are not signed in.
 */
export const testWithHttpCache = test.extend({
  context: async ({ extensionPath, baseURL, locale, timezoneId }, use) => {
    const rtl = await serveRtlOverHttps();
    const context = await launchWithExtension(extensionPath, { baseURL, locale, timezoneId }, [
      `--host-resolver-rules=${rtlHosts.map((host) => `MAP ${host} 127.0.0.1:${rtl.port}`).join(",")}`,
      // Trusts this one certificate. With --ignore-certificate-errors Chromium would not cache the pages.
      `--ignore-certificate-errors-spki-list=${rtl.publicKeyHash}`,
    ]);
    await use(context);
    await context.close();
    rtl.close();
  },
});

/** Forwards HTTPS requests to the mock RTL+, with a certificate made for this run. */
async function serveRtlOverHttps(): Promise<{ port: number; publicKeyHash: string; close(): void }> {
  const { key, cert } = await selfSignedCertificate();
  const server = createServer({ key, cert }, (request, response) => {
    const url = mockRtlUrl(new URL(request.url ?? "/", "https://plus.rtl.de").href);
    const forwarded = httpRequest(url, { method: request.method, headers: request.headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    });
    forwarded.on("error", () => response.destroy());
    request.pipe(forwarded);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const publicKey = new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" });
  return {
    port: (server.address() as AddressInfo).port,
    publicKeyHash: createHash("sha256").update(publicKey).digest("base64"),
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

async function selfSignedCertificate(): Promise<{ key: string; cert: string }> {
  const directory = await mkdtemp(join(tmpdir(), "film-tracker-rtl-"));
  const keyPath = join(directory, "key.pem");
  const certPath = join(directory, "cert.pem");
  try {
    await run("openssl", [
      ...["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "1"],
      ...["-subj", "/CN=plus.rtl.de", "-addext", `subjectAltName=${rtlHosts.map((host) => `DNS:${host}`).join(",")}`],
      ...["-keyout", keyPath, "-out", certPath],
    ]);
    return { key: await readFile(keyPath, "utf8"), cert: await readFile(certPath, "utf8") };
  } finally {
    await rm(directory, { recursive: true });
  }
}

/** The extension APIs the fixture uses in the service worker. */
type ChromeForTests = {
  tabs: { query(query: { url: string }): Promise<unknown[]> };
  action: { onClicked: { dispatch(tab: unknown): void } };
};

/** Enters the API address and the key on the extension's options page. */
export async function configure(page: Page, extension: Extension, extensionKey: string): Promise<void> {
  await page.goto(extension.optionsUrl);
  await page.getByRole("textbox", { name: "API address" }).fill(pod.baseUrl);
  await page.getByLabel("Extension key").fill(extensionKey);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
}

export { expect };

// Browser side: opens the app from the test pod and reads what it shows.
import { expect } from "vitest";
import { page, type FrameLocator, type Locator } from "vitest/browser";

const appOrigin = "http://localhost:8150";

/**
 * Loads the app into a full-size iframe, because the test runs inside the
 * page Vitest controls. Query the returned frame with role-based locators.
 */
export async function openApp(path: string): Promise<FrameLocator> {
  document.querySelector("iframe[data-app]")?.remove();
  const iframe = document.createElement("iframe");
  iframe.dataset.app = "";
  iframe.title = "app";
  iframe.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
  const loaded = new Promise((resolve) => iframe.addEventListener("load", resolve, { once: true }));
  iframe.src = `${appOrigin}${path}`;
  document.body.append(iframe);
  await loaded;
  return page.frameLocator(page.elementLocator(iframe));
}

/** Reloads the app opened with `openApp`, at the URL it shows now. */
export async function reloadApp(): Promise<FrameLocator> {
  const iframe = document.querySelector<HTMLIFrameElement>("iframe[data-app]");
  if (!iframe?.contentWindow) {
    throw new Error("Open the app with openApp before reloading it");
  }
  const loaded = new Promise((resolve) => iframe.addEventListener("load", resolve, { once: true }));
  iframe.contentWindow.location.reload();
  await loaded;
  return page.frameLocator(page.elementLocator(iframe));
}

/** One object per body row, keyed by the column headers, with each cell's visible text. */
export async function tableData(table: Locator): Promise<Record<string, string>[]> {
  await expect.element(table).toBeVisible();
  const element = table.element() as HTMLTableElement;
  const headers = [...element.querySelectorAll("thead th")].map(text);
  return [...element.querySelectorAll("tbody tr")].map((row) =>
    Object.fromEntries([...row.querySelectorAll("th, td")].map((cell, i) => [headers[i], text(cell)])),
  );
}

function text(element: Element): string {
  return (element as HTMLElement).innerText.trim();
}

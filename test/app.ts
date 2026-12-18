// Reads what the app shows, beyond what Playwright's assertions cover.
import { expect, type Locator } from "@playwright/test";

/** One object per body row, keyed by the column headers, with each cell's visible text. */
export async function tableData(table: Locator): Promise<Record<string, string>[]> {
  await expect(table).toBeVisible();
  return table.evaluate((element) => {
    const text = (cell: Element) => (cell as HTMLElement).innerText.trim();
    const headers = [...element.querySelectorAll("thead th")].map(text);
    return [...element.querySelectorAll("tbody tr")].map((row) =>
      Object.fromEntries([...row.querySelectorAll("th, td")].map((cell, i) => [headers[i], text(cell)])),
    );
  });
}

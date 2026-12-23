// Reads what the app shows, beyond what Playwright's assertions cover.
import { expect, type Locator, type Page } from "@playwright/test";

/**
 * One object per body row, keyed by the column headers, with each cell's
 * visible text. Found by role only: `columnheader`, then the rows that have
 * `cell`s. Use it with `expect.poll`, so the read retries until the list settles.
 * It never throws: `expect.poll` would fail at once instead of retrying, for
 * example when the headers are read while the list is still loading.
 */
export async function tableData(table: Locator): Promise<Record<string, string>[]> {
  const headers = (await table.getByRole("columnheader").allInnerTexts()).map((text) => text.trim());
  const rows = await table.getByRole("row").filter({ has: table.page().getByRole("cell") }).all();
  return Promise.all(
    rows.map(async (row) => {
      const cells = await row.getByRole("cell").allInnerTexts();
      return Object.fromEntries(cells.map((text, i) => [headers[i], text.trim()]));
    }),
  );
}

/** The Title column of `tableData`, for tests about which films are listed. */
export async function listedTitles(table: Locator): Promise<string[]> {
  return (await tableData(table)).map(({ Title }) => Title);
}

/** Checks that the page fits its viewport's width, so it doesn't scroll sideways. */
export async function expectNoSidewaysScrolling(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0);
}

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

/** The film cards of the film list, in the listed order. */
export function filmCards(page: Page): Locator {
  return page.getByRole("list", { name: "Films" }).getByRole("article");
}

/** The card of the film with this title. */
export function filmCard(page: Page, title: string): Locator {
  return page.getByRole("list", { name: "Films" }).getByRole("article", { name: title, exact: true });
}

/**
 * Each card's visible text, one entry per line, in the listed order. Use it
 * with `expect.poll`, so the read retries until the list settles.
 */
export async function cardLines(page: Page): Promise<string[][]> {
  return (await filmCards(page).allInnerTexts()).map(lines);
}

/** The visible text of a card or of the details, one entry per line. */
export async function textLines(container: Locator): Promise<string[]> {
  return lines(await container.innerText());
}

/** The titles of the listed films, for tests about which films are listed. */
export async function listedTitles(page: Page): Promise<string[]> {
  return filmCards(page).getByRole("heading").allInnerTexts();
}

/** The details of the film with this title, while they are open. */
export function filmDetails(page: Page, title: string): Locator {
  return page.getByRole("dialog", { name: title, exact: true });
}

/** Opens the film's details with the title link on its card, and returns them. */
export async function openFilmDetails(page: Page, title: string): Promise<Locator> {
  await filmCard(page, title).getByRole("link", { name: title, exact: true }).click();
  const details = filmDetails(page, title);
  await expect(details).toBeVisible();
  return details;
}

/** The control in a film's details that sets its status. */
export function statusSelect(details: Locator): Locator {
  return details.getByRole("combobox", { name: "Status", exact: true });
}

/** The status a film's details show as chosen. */
export function chosenStatus(details: Locator): Locator {
  return statusSelect(details).getByRole("option", { selected: true });
}

/**
 * The text of a group in a card or in the details, such as "Known words" or
 * "Cast", lines joined by "\n"; `undefined` when there is no such group.
 */
export async function groupText(container: Locator, name: string): Promise<string | undefined> {
  const group = container.getByRole("group", { name, exact: true });
  if ((await group.count()) === 0) return undefined;
  return lines(await group.innerText()).join("\n");
}

/** Visible text as its non-empty lines; paragraphs in `innerText` leave blank lines between them. */
function lines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Checks that the page fits its viewport's width, so it doesn't scroll sideways. */
export async function expectNoSidewaysScrolling(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0);
}

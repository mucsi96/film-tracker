import type { Locator, Page } from "@playwright/test";
import { openFilmDetails, statusSelect } from "../app.ts";
import { createExtensionKey, createFilm, setLearnLanguageSettings } from "../db.ts";
import { configure, expect, test } from "../extension.ts";
import { makeLearnLanguageFail, setKnownLemmas } from "../learn-language.ts";

// Pages of the mock RTL+ (test/mock_rtl).
const rtl = "https://plus.rtl.de";
const startPage = `${rtl}/`;

const key = "extension-test-key";
const eightLemmas = { garten: 3, rose: 2, haus: 1, wasser: 1, gehen: 4, sehen: 2, morgen: 1, danke: 1 };

/** The badge on one card or header, or every badge in a page. */
const badge = (within: Page | Locator) => within.getByRole("img", { name: /^Saved in Film Tracker/ });
const row = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const card = (row: Locator, title: string) => row.getByRole("article", { name: title, exact: true });
const poster = (page: Page, title: string) => card(row(page, "Neu im Programm"), title);

/** Saves a film the mock RTL+ shows, as an earlier capture did. */
async function saveFilm(
  programId: number,
  title: string,
  lemmas?: Record<string, number>,
  status: Status = {},
): Promise<void> {
  await createFilm({ programId, title, year: 2024, genres: ["Drama"], lemmas, ...status });
}
const saveWintergarten = (lemmas?: Record<string, number>, status?: Status) =>
  saveFilm(100001, "Der Wintergarten", lemmas, status);

/** A saved film's status; not watched when empty. */
type Status = { watchedAt?: string; watching?: boolean };
const watched: Status = { watchedAt: "2026-12-31T20:00:00Z" };
const watching: Status = { watching: true };

/** Makes Learn Language know 5 of `eightLemmas`, which is 62%. */
async function knowFiveLemmas(): Promise<void> {
  await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
  await setKnownLemmas(["garten", "rose", "haus", "wasser", "gehen"]);
}

test.beforeEach(async () => {
  await createExtensionKey({ name: "Windows Chrome", key, createdAt: "2026-12-10T09:30:00Z" });
});

test.describe("with a valid key", () => {
  test.beforeEach(({ page, extension }) => configure(page, extension, key));

  test("puts a badge on every image of a saved film and none on an unsaved one", async ({ page }) => {
    await saveWintergarten();

    await page.goto(startPage);

    await expect(badge(poster(page, "Der Wintergarten"))).toBeVisible();
    await expect(badge(card(row(page, "Top 10"), "Der Wintergarten"))).toBeVisible();
    await expect(poster(page, "Im Nebel")).toBeVisible();
    // The film's text link at the bottom has none either.
    await expect(badge(page)).toHaveCount(2);
  });

  test("puts a badge on a continue watching card, whose link to the player lies beside the image", async ({ page }) => {
    await saveFilm(100011, "Das Gewächshaus");

    await page.goto(startPage);

    await expect(badge(card(row(page, "Weiterschauen"), "Das Gewächshaus"))).toBeVisible();
  });

  test("puts a badge on the large header of a film's program page", async ({ page }) => {
    await saveWintergarten();

    await page.goto(`${rtl}/der-wintergarten-p_100001`);

    await expect(badge(row(page, "Der Wintergarten"))).toBeVisible();
  });

  test("puts no badge on a text link", async ({ page }) => {
    await saveWintergarten();
    await saveFilm(100007, "Später mal");

    await page.goto(startPage);

    await expect(badge(poster(page, "Der Wintergarten"))).toBeVisible();
    const links = page.getByRole("navigation", { name: "Beliebte Filme" });
    await expect(links.getByRole("link", { name: "Später mal" })).toBeVisible();
    await expect(badge(links)).toHaveCount(0);
    // Only the two images of "Der Wintergarten".
    await expect(badge(page)).toHaveCount(2);
  });

  test("shows the share of the film's words the owner knows, rounded down", async ({ page }) => {
    await saveWintergarten(eightLemmas);
    await knowFiveLemmas();

    await page.goto(startPage);

    const shown = badge(poster(page, "Der Wintergarten"));
    await expect(shown).toHaveText("62%");
    await expect(shown).toHaveAccessibleName("Saved in Film Tracker, 62% of words known");
  });

  test("Badge on RTL+ ignores articles", async ({ page }) => {
    await saveWintergarten({ der: 300, ein: 120, gehen: 20, schwert: 2 });
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(["der", "ein", "gehen"]);

    await page.goto(startPage);

    await expect(badge(poster(page, "Der Wintergarten"))).toHaveText("50%");
  });

  test("says Saved when Learn Language does not answer", async ({ page }) => {
    await saveWintergarten(eightLemmas);
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await makeLearnLanguageFail();

    await page.goto(startPage);

    const shown = badge(poster(page, "Der Wintergarten"));
    await expect(shown).toHaveText("Saved");
    await expect(shown).toHaveAccessibleName("Saved in Film Tracker");
  });

  test("says Saved for a film without lemmas", async ({ page }) => {
    await saveWintergarten();
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(["garten"]);

    await page.goto(startPage);

    await expect(badge(poster(page, "Der Wintergarten"))).toHaveText("Saved");
  });

  test("Watched film with a known share", async ({ page }) => {
    await saveWintergarten(eightLemmas, watched);
    await knowFiveLemmas();

    await page.goto(startPage);

    const shown = badge(poster(page, "Der Wintergarten"));
    await expect(shown).toHaveText("Watched 62%", { useInnerText: true });
    await expect(shown).toHaveAccessibleName("Saved in Film Tracker, watched, 62% of words known");
  });

  test("Watched film without a share", async ({ page }) => {
    await saveWintergarten(undefined, watched);

    await page.goto(startPage);

    const shown = badge(poster(page, "Der Wintergarten"));
    await expect(shown).toHaveText("Watched Saved", { useInnerText: true });
    await expect(shown).toHaveAccessibleName("Saved in Film Tracker, watched");
  });

  test("Film being watched with a known share", async ({ page }) => {
    await saveWintergarten(eightLemmas, watching);
    await knowFiveLemmas();

    await page.goto(startPage);

    const shown = badge(poster(page, "Der Wintergarten"));
    await expect(shown).toHaveText("Watching 62%", { useInnerText: true });
    await expect(shown).toHaveAccessibleName("Saved in Film Tracker, watching, 62% of words known");
  });

  test("Film being watched without a share", async ({ page }) => {
    await saveWintergarten(undefined, watching);

    await page.goto(startPage);

    const shown = badge(poster(page, "Der Wintergarten"));
    await expect(shown).toHaveText("Watching Saved", { useInnerText: true });
    await expect(shown).toHaveAccessibleName("Saved in Film Tracker, watching");
  });

  test("Marked in the web app since the page was loaded", async ({ page, context }) => {
    await saveWintergarten(eightLemmas);
    await knowFiveLemmas();
    await page.goto(startPage);
    const shown = badge(poster(page, "Der Wintergarten"));
    // Film that is not watched: only its share.
    await expect(shown).toHaveText("62%");

    const webApp = await context.newPage();
    await webApp.goto("/");
    const details = await openFilmDetails(webApp, "Der Wintergarten");
    await statusSelect(details).selectOption({ label: "Watched" });
    await expect(details.getByRole("status")).toHaveText(/^Watched on/);
    await page.reload();

    await expect(shown).toHaveText("Watched 62%", { useInnerText: true });
  });

  test("puts a badge on a card RTL+ adds later", async ({ page }) => {
    await saveWintergarten();
    await saveFilm(100006, "Stille Wasser");
    await page.goto(startPage);
    await expect(badge(poster(page, "Der Wintergarten"))).toBeVisible();

    await page.getByRole("button", { name: "Mehr laden" }).click();

    await expect(badge(poster(page, "Stille Wasser"))).toBeVisible();
  });

  test("removes the badge when RTL+ changes the card to an unsaved film", async ({ page }) => {
    await saveWintergarten();
    await page.goto(startPage);
    await expect(badge(poster(page, "Der Wintergarten"))).toBeVisible();

    await page.getByRole("button", { name: "Weiterblättern" }).click();

    await expect(poster(page, "Der Wintergarten")).toHaveCount(0);
    await expect(badge(row(page, "Neu im Programm"))).toHaveCount(0);
  });

  test("follows a move to another RTL+ page and back without a reload", async ({ page }) => {
    await saveWintergarten();
    await saveFilm(100006, "Stille Wasser");
    await page.goto(startPage);
    await expect(badge(poster(page, "Der Wintergarten"))).toBeVisible();

    await page.getByRole("link", { name: "Alle Filme" }).click();
    await expect(page.getByRole("heading", { name: "Filme", exact: true })).toBeVisible();
    await expect(badge(card(row(page, "Drama"), "Stille Wasser"))).toBeVisible();

    await page.goBack();
    await expect(badge(poster(page, "Der Wintergarten"))).toBeVisible();
  });

  test("puts a badge on a film captured since the page was loaded", async ({ page, extension }) => {
    await saveWintergarten();
    await page.goto(startPage);
    // The badges are there, so the film's missing one is not just late.
    await expect(badge(poster(page, "Der Wintergarten"))).toBeVisible();
    const wideCard = card(row(page, "Weiterschauen"), "Das Gewächshaus");
    await expect(badge(wideCard)).toHaveCount(0);

    await wideCard.getByRole("link", { name: "Das Gewächshaus" }).click();
    await expect(page.getByText("Wiedergabe läuft")).toBeVisible();
    await extension.clickAction(page);
    await expect(page.getByRole("status")).toContainText("Saved “Das Gewächshaus”");
    await page.goBack();

    await expect(badge(wideCard)).toBeVisible();
  });

  test("opens the film on a click where the badge is", async ({ page }) => {
    await saveWintergarten();
    await page.goto(startPage);
    const shown = badge(poster(page, "Der Wintergarten"));
    await expect(shown).toBeVisible();

    // The mouse, not `click()`, which refuses an element that lets clicks through.
    const { x, y, width, height } = (await shown.boundingBox())!;
    await page.mouse.click(x + width / 2, y + height / 2);

    await expect(page).toHaveURL(`${rtl}/der-wintergarten-p_100001`);
    await expect(page.getByRole("heading", { name: "Der Wintergarten" })).toBeVisible();
  });
});

test.describe("without a valid key", () => {
  /**
   * Expects an RTL+ page opened before a valid key was entered to stay without badges and messages.
   * A second page, opened with the key, shows its badge first, so the first had the time to.
   */
  async function expectUntouched(page: Page, options: Page): Promise<void> {
    await options.goto(startPage);
    await expect(badge(poster(options, "Der Wintergarten"))).toBeVisible();

    await expect(poster(page, "Der Wintergarten")).toBeVisible();
    await expect(badge(page)).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
  }

  test("leaves RTL+ alone when the extension is not configured", async ({ page, context, extension }) => {
    await saveWintergarten();
    await page.goto(startPage);

    const options = await context.newPage();
    await configure(options, extension, key);

    await expectUntouched(page, options);
  });

  test("leaves RTL+ alone when the key is rejected", async ({ page, context, extension }) => {
    await saveWintergarten();
    const options = await context.newPage();
    await configure(options, extension, "revoked-key");
    const rejected = context.waitForEvent("response", (response) => response.url().endsWith("/api/extension/films"));
    await page.goto(startPage);
    expect((await rejected).status()).toBe(401);

    await configure(options, extension, key);

    await expectUntouched(page, options);
  });
});

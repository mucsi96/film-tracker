import type { BrowserContext, Page } from "@playwright/test";
import { tableData } from "../app.ts";
import { createExtensionKey, getFilmId, getFilmSentences } from "../db.ts";
import { expect, test, type Extension } from "../extension.ts";
import { rtlSegmentRequests } from "../rtl.ts";

// Player pages of the mock RTL+ (test/mock_rtl), each a capture scenario.
const rtl = "https://plus.rtl.de";
const players = {
  film: `${rtl}/der-wintergarten-p_100001/video/der-wintergarten-c_200001`,
  seriesEpisode: `${rtl}/die-nachbarn-p_100002/video/die-nachbarn-c_200002`,
  unknownKind: `${rtl}/der-fall-morgenrot-p_100003/video/der-fall-morgenrot-c_200003`,
  noYear: `${rtl}/sommer-am-see-p_100004/video/sommer-am-see-c_200004`,
  noGenre: `${rtl}/nachtzug-p_100005/video/nachtzug-c_200005`,
  subtitlesOff: `${rtl}/stille-wasser-p_100006/video/stille-wasser-c_200006`,
};

const key = "extension-test-key";

const message = (page: Page) => page.getByRole("status");
const error = (page: Page) => page.getByRole("alert");
const optionsHeading = (page: Page) => page.getByRole("heading", { name: "Film Tracker options" });

/** Enters the API address and the key on the extension's options page. */
async function configure(page: Page, extension: Extension, extensionKey: string): Promise<void> {
  await page.goto(extension.optionsUrl);
  await page.getByRole("textbox", { name: "API address" }).fill("http://localhost:8150");
  await page.getByLabel("Extension key").fill(extensionKey);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
}

/** Opens a player page and waits until it has loaded German subtitles, as playing with them on does. */
async function playWithSubtitles(page: Page, player: string): Promise<void> {
  await page.goto(player);
  await expect(page.getByText("Untertitel: Deutsch")).toBeVisible();
}

async function expectNoFilmsSaved(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "No films yet" })).toBeVisible();
}

/** The page the extension opens next, such as its options page. */
function nextPage(context: BrowserContext): Promise<Page> {
  return context.waitForEvent("page");
}

test.describe("capturing from the extension", () => {
  test.beforeEach(async ({ page, extension }) => {
    await createExtensionKey({ name: "Windows Chrome", key, createdAt: "2026-12-10T09:30:00Z" });
    await configure(page, extension, key);
  });

  test("saves the playing film with its subtitles as sentences and lists it in the app", async ({ page, extension }) => {
    await playWithSubtitles(page, players.film);

    await extension.clickAction(page);

    await expect(message(page)).toHaveText("Saved “Der Wintergarten” with 4 sentences.");
    await page.goto("/");
    await expect
      .poll(() => tableData(page.getByRole("table")))
      .toEqual([
        {
          Poster: "",
          Title: "Der Wintergarten",
          Year: "2024",
          Genres: "Romantik, Drama",
          Duration: "3 min",
          Cast: "",
          Description: "Der Wintergarten: eine ausgedachte Geschichte für die Tests.",
        },
      ]);
    // Cues from every minute of the film, each once, though segments repeat a cue at their edges.
    expect(await getFilmSentences(await getFilmId(100001))).toEqual([
      { startMs: 5000, endMs: 8000, text: "Hast du die Rosen im Wintergarten gegossen?" },
      { startMs: 58000, endMs: 65000, text: "Noch nicht, aber ich mache es gleich." },
      { startMs: 130000, endMs: 132000, text: "Danke!" },
      { startMs: 130000, endMs: 132000, text: "Bis morgen." },
    ]);
  });

  test("says it works only on an RTL+ film player page", async ({ page, extension }) => {
    await page.goto(`${rtl}/`);

    await extension.clickAction(page);

    await expect(error(page)).toHaveText("Film Tracker captures only on an RTL+ film player page.");
    await expectNoFilmsSaved(page);
  });

  test("refuses a series episode without fetching its subtitles", async ({ page, extension }) => {
    await playWithSubtitles(page, players.seriesEpisode);

    await extension.clickAction(page);

    await expect(error(page)).toHaveText("Series are not supported yet, only films.");
    // Only the segment the player itself loaded.
    expect(await rtlSegmentRequests()).toEqual(["/subtitles/100002/textstream_deu=1000-60000.dash"]);
    await expectNoFilmsSaved(page);
  });

  test("refuses a video it cannot tell is a film", async ({ page, extension }) => {
    await playWithSubtitles(page, players.unknownKind);

    await extension.clickAction(page);

    await expect(error(page)).toHaveText("Could not tell whether this video is a film.");
    await expectNoFilmsSaved(page);
  });

  for (const [missing, player] of [
    ["year", players.noYear],
    ["genre", players.noGenre],
  ]) {
    test(`fails when the program page has no ${missing}`, async ({ page, extension }) => {
      await playWithSubtitles(page, player);

      await extension.clickAction(page);

      await expect(error(page)).toHaveText(`Capture failed: the ${missing} could not be read from the RTL+ program page.`);
      await expectNoFilmsSaved(page);
    });
  }

  test("asks to turn on German subtitles when they were never on", async ({ page, extension }) => {
    await page.goto(players.subtitlesOff);
    await expect(page.getByText("Untertitel: Aus")).toBeVisible();

    await extension.clickAction(page);

    await expect(error(page)).toHaveText(
      "No German subtitles have been loaded on this page. Turn on German subtitles, play a few seconds and try again.",
    );
    await expectNoFilmsSaved(page);
  });
});

test("asks to be configured and opens its options when it has no key", async ({ page, context, extension }) => {
  await playWithSubtitles(page, players.film);

  const options = nextPage(context);
  await extension.clickAction(page);

  await expect(error(page)).toHaveText(
    "Film Tracker needs to be configured first: enter its API address and an extension key.",
  );
  await expect(optionsHeading(await options)).toBeVisible();
  await expectNoFilmsSaved(page);
});

test("says when the API rejects the key and links to its options", async ({ page, context, extension }) => {
  await configure(page, extension, "revoked-key");
  await playWithSubtitles(page, players.film);

  await extension.clickAction(page);

  await expect(error(page)).toHaveText("Capture failed: the extension key is invalid or revoked.");
  const options = nextPage(context);
  await page.getByRole("link", { name: "Open the options" }).click();
  await expect(optionsHeading(await options)).toBeVisible();
  await expectNoFilmsSaved(page);
});

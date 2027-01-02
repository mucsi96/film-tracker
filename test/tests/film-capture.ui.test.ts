import type { BrowserContext, Page } from "@playwright/test";
import { cardLines, groupText, openFilmDetails } from "../app.ts";
import { createExtensionKey, getFilmId, getFilmSentences, getPosterFiles, getPosterPath, getTmdbId } from "../db.ts";
import { configure, expect, test, testWithHttpCache, type Extension } from "../extension.ts";
import { whilePaused } from "../pod.ts";
import { changeRtlFilm, rtlImage, rtlSegmentRequests } from "../rtl.ts";
import { makeTmdbFail, makeTmdbSlow, resetTmdb } from "../tmdb.ts";

// Player pages of the mock RTL+ (test/mock_rtl), each a capture scenario.
const rtl = "https://plus.rtl.de";
const players = {
  film: `${rtl}/der-wintergarten-p_100001/video/der-wintergarten-c_200001`,
  seriesEpisode: `${rtl}/die-nachbarn-p_100002/video/die-nachbarn-c_200002`,
  unknownKind: `${rtl}/der-fall-morgenrot-p_100003/video/der-fall-morgenrot-c_200003`,
  noYear: `${rtl}/sommer-am-see-p_100004/video/sommer-am-see-c_200004`,
  noGenre: `${rtl}/nachtzug-p_100005/video/nachtzug-c_200005`,
  noGermanSubtitles: `${rtl}/stille-wasser-p_100006/video/stille-wasser-c_200006`,
  notStarted: `${rtl}/spaeter-mal-p_100007/video/spaeter-mal-c_200007`,
  posterUnavailable: `${rtl}/ohne-bild-p_100008/video/ohne-bild-c_200008`,
  posterNotAnImage: `${rtl}/falsches-bild-p_100009/video/falsches-bild-c_200009`,
  notOnTmdb: `${rtl}/im-nebel-p_100010/video/im-nebel-c_200010`,
};

const key = "extension-test-key";

/** The top 5 of the mock TMDB's movie for "Der Wintergarten", in billing order. */
const wintergartenCast = "Lotte Winter, Rosa Gärtner, Paul Gießkanne, Mia Glashaus, Jonas Beet";
const noCastFound = "No cast found on TMDB.";

const message = (page: Page) => page.getByRole("status");
const error = (page: Page) => page.getByRole("alert");
const optionsHeading = (page: Page) => page.getByRole("heading", { name: "Film Tracker options" });

/** Opens a player page and waits until the film plays, which loads its stream manifest. */
async function play(page: Page, player: string): Promise<void> {
  await page.goto(player);
  await expect(page.getByText("Wiedergabe läuft")).toBeVisible();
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
    await play(page, players.film);

    await extension.clickAction(page);

    await expect(message(page)).toHaveText("Saved “Der Wintergarten” with 4 sentences.");
    await page.goto("/");
    await expect
      .poll(() => cardLines(page))
      .toEqual([
        [
          "Der Wintergarten",
          "2024 · 3 min",
          "Romantik, Drama",
          "Choose Learn Language source groups in Settings",
        ],
      ]);
    const details = await openFilmDetails(page, "Der Wintergarten");
    expect(await groupText(details, "Cast")).toBe(wintergartenCast);
    await expect(details.getByRole("button", { name: "Mark as watched" })).toBeVisible();
    await expect(details.getByText("Der Wintergarten: eine ausgedachte Geschichte für die Tests.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();
    // Cues from every minute of the film, each once, though segments repeat a cue at their edges.
    expect(await getFilmSentences(await getFilmId(100001))).toEqual([
      { startMs: 5000, endMs: 8000, text: "Hast du die Rosen im Wintergarten gegossen?" },
      { startMs: 58000, endMs: 65000, text: "Noch nicht, aber ich mache es gleich." },
      { startMs: 130000, endMs: 132000, text: "Danke!" },
      { startMs: 130000, endMs: 132000, text: "Bis morgen." },
    ]);
    await expect(page.getByRole("img", { name: "Poster", exact: true })).toHaveJSProperty("naturalWidth", 40);
  });

  test("stores the program's key art as the poster, not a still from the film", async ({ page, extension }) => {
    await play(page, players.film);

    await extension.clickAction(page);

    await expect(message(page)).toHaveText("Saved “Der Wintergarten” with 4 sentences.");
    // The program page's key art is image 100001; the player page's still is the clip's, 200001.
    const posters = await getPosterFiles();
    expect(posters.map(({ path }) => path)).toEqual([await getPosterPath(100001)]);
    expect(posters[0].bytes.equals(await rtlImage(100001))).toBe(true);
    expect(posters[0].bytes.equals(await rtlImage(200001))).toBe(false);
  });

  for (const [problem, player, title] of [
    ["is unavailable", players.posterUnavailable, "Ohne Bild"],
    ["is not an image", players.posterNotAnImage, "Falsches Bild"],
  ]) {
    test(`saves the film without a poster when its poster ${problem}`, async ({ page, extension }) => {
      await play(page, player);

      await extension.clickAction(page);

      await expect(message(page)).toHaveText(`Saved “${title}” with 4 sentences, without a poster. ${noCastFound}`);
      await page.goto("/");
      await expect(page.getByRole("article", { name: title, exact: true }).getByRole("img", { name: "No poster" })).toBeVisible();
      expect(await getPosterFiles()).toEqual([]);
    });
  }

  test.describe("a film captured again", () => {
    /** Captures the film as it first is on RTL+. */
    async function captureFirst(page: Page, extension: Extension): Promise<void> {
      await play(page, players.film);
      await extension.clickAction(page);
      await expect(message(page)).toHaveText("Saved “Der Wintergarten” with 4 sentences.");
    }

    test("replaces its metadata, genres and sentences", async ({ page, extension }) => {
      await captureFirst(page, extension);
      await changeRtlFilm(100001);

      await play(page, players.film);
      await extension.clickAction(page);

      await expect(message(page)).toHaveText(`Saved “Der Wintergarten (Neufassung)” with 3 sentences. ${noCastFound}`);
      await page.goto("/");
      await expect
        .poll(() => cardLines(page))
        .toEqual([
          [
            "Der Wintergarten (Neufassung)",
            "2024 · 3 min",
            "Drama, Musik",
            "Choose Learn Language source groups in Settings",
          ],
        ]);
      const details = await openFilmDetails(page, "Der Wintergarten (Neufassung)");
      // TMDB has no movie with the new title.
      expect(await groupText(details, "Cast")).toBe(noCastFound);
      await expect(
        details.getByText("Der Wintergarten (Neufassung): eine ausgedachte Geschichte für die Tests."),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(details).toBeHidden();
    await expect(details).toBeHidden();
      await expect(page.getByRole("combobox", { name: "Genre" }).getByRole("option")).toHaveText([
        "All genres",
        "Drama",
        "Musik",
      ]);
      expect(await getFilmSentences(await getFilmId(100001))).toEqual([
        { startMs: 10000, endMs: 12000, text: "Der Garten ist leer." },
        { startMs: 70000, endMs: 72000, text: "Wer hat die Rosen mitgenommen?" },
        { startMs: 125000, endMs: 127000, text: "Niemand weiß es." },
      ]);
    });

    test("shows its new key art and stores only that poster", async ({ page, extension }) => {
      await captureFirst(page, extension);
      await changeRtlFilm(100001, { keyArt: "new" });

      await play(page, players.film);
      await extension.clickAction(page);

      await expect(message(page)).toHaveText(`Saved “Der Wintergarten (Neufassung)” with 3 sentences. ${noCastFound}`);
      await page.goto("/");
      // The first key art is 40 pixels wide, the new one 36.
      await expect(page.getByRole("img", { name: "Poster", exact: true })).toHaveJSProperty("naturalWidth", 36);
      const posters = await getPosterFiles();
      expect(posters.map(({ path }) => path)).toEqual([await getPosterPath(100001)]);
      expect(posters[0].bytes.equals(await rtlImage(300001))).toBe(true);
    });

    test("keeps its earlier poster when the key art is unavailable", async ({ page, extension }) => {
      await captureFirst(page, extension);
      const earlier = await getPosterFiles();
      await changeRtlFilm(100001, { keyArt: "unavailable" });

      await play(page, players.film);
      await extension.clickAction(page);

      await expect(message(page)).toHaveText(`Saved “Der Wintergarten (Neufassung)” with 3 sentences, without a poster. ${noCastFound}`);
      await page.goto("/");
      await expect(page.getByRole("img", { name: "Poster", exact: true })).toHaveJSProperty("naturalWidth", 40);
      expect(await getPosterFiles()).toEqual(earlier);
      expect(await getPosterPath(100001)).toBe(earlier[0].path);
    });
  });

  test.describe("the cast lookup", () => {
    /** The cast shown in the details of the film with this title. */
    async function shownCast(page: Page, title: string): Promise<string | undefined> {
      return groupText(await openFilmDetails(page, title), "Cast");
    }

    test("shows the main cast of a film matched on TMDB, top-billed first", async ({ page, extension }) => {
      await play(page, players.film);

      await extension.clickAction(page);

      await expect(message(page)).toHaveText("Saved “Der Wintergarten” with 4 sentences.");
      await page.goto("/");
      expect(await shownCast(page, "Der Wintergarten")).toBe(wintergartenCast);
      expect(await getTmdbId(100001)).toBe(900001);
    });

    test("says that TMDB has no match for the film", async ({ page, extension }) => {
      await play(page, players.notOnTmdb);

      await extension.clickAction(page);

      await expect(message(page)).toHaveText(`Saved “Im Nebel” with 4 sentences. ${noCastFound}`);
      await page.goto("/");
      expect(await shownCast(page, "Im Nebel")).toBe(noCastFound);
    });

    test("says that the lookup failed when TMDB does not answer within 10 seconds", async ({ page, extension }) => {
      // The API gives up on TMDB after 10 s.
      test.setTimeout(60_000);
      await makeTmdbSlow();
      await play(page, players.film);

      await extension.clickAction(page);

      await expect(message(page)).toHaveText(
        "Saved “Der Wintergarten” with 4 sentences. The cast lookup failed; capture the film again to retry.",
        { timeout: 30_000 },
      );
      await page.goto("/");
      expect(await shownCast(page, "Der Wintergarten")).toBe("Cast lookup failed. Capture the film again to retry.");
    });

    test("shows the cast and no lookup message once a re-capture finds it", async ({ page, extension }) => {
      await makeTmdbFail();
      await play(page, players.film);
      await extension.clickAction(page);
      await expect(message(page)).toHaveText(
        "Saved “Der Wintergarten” with 4 sentences. The cast lookup failed; capture the film again to retry.",
      );
      await resetTmdb();

      await play(page, players.film);
      await extension.clickAction(page);

      await expect(message(page)).toHaveText("Saved “Der Wintergarten” with 4 sentences.");
      await page.goto("/");
      expect(await shownCast(page, "Der Wintergarten")).toBe(wintergartenCast);
    });
  });

  test("saves nothing when the subtitles cannot be split into sentences", async ({ page, extension }) => {
    // The API waits 30 s for the paused NLP service before it gives up.
    test.setTimeout(60_000);
    await play(page, players.film);

    await whilePaused("nlp", async () => {
      await extension.clickAction(page);

      await expect(error(page)).toHaveText("Capture failed: The subtitles could not be split into sentences.", {
        timeout: 45_000,
      });
    });
    await expectNoFilmsSaved(page);
  });

  test("says it works only on an RTL+ film player page", async ({ page, extension }) => {
    await page.goto(`${rtl}/`);

    await extension.clickAction(page);

    await expect(error(page)).toHaveText("Film Tracker captures only on an RTL+ film player page.");
    await expectNoFilmsSaved(page);
  });

  test("refuses a series episode without fetching its subtitles", async ({ page, extension }) => {
    await play(page, players.seriesEpisode);

    await extension.clickAction(page);

    await expect(error(page)).toHaveText("Series are not supported yet, only films.");
    expect(await rtlSegmentRequests()).toEqual([]);
    await expectNoFilmsSaved(page);
  });

  test("refuses a video it cannot tell is a film", async ({ page, extension }) => {
    await play(page, players.unknownKind);

    await extension.clickAction(page);

    await expect(error(page)).toHaveText("Could not tell whether this video is a film.");
    await expectNoFilmsSaved(page);
  });

  for (const [missing, player] of [
    ["year", players.noYear],
    ["genre", players.noGenre],
  ]) {
    test(`fails when the program page has no ${missing}`, async ({ page, extension }) => {
      await play(page, player);

      await extension.clickAction(page);

      await expect(error(page)).toHaveText(`Capture failed: the ${missing} could not be read from the RTL+ program page.`);
      await expectNoFilmsSaved(page);
    });
  }

  test("says when the film has no German subtitles", async ({ page, extension }) => {
    await play(page, players.noGermanSubtitles);

    await extension.clickAction(page);

    await expect(error(page)).toHaveText("This film has no German subtitles on RTL+.");
    expect(await rtlSegmentRequests()).toEqual([]);
    await expectNoFilmsSaved(page);
  });

  test.describe("a film reached inside RTL+", () => {
    /** Plays "Der Wintergarten", then follows its link to another film, which opens without a reload. */
    async function moveTo(page: Page, title: string): Promise<void> {
      await play(page, players.film);
      await page.getByRole("link", { name: title }).click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    }

    test("captures the film reached inside RTL+, not the one played before it", async ({ page, extension }) => {
      await moveTo(page, "Das Gewächshaus");
      await expect(page.getByText("Wiedergabe läuft")).toBeVisible();

      await extension.clickAction(page);

      await expect(message(page)).toHaveText(`Saved “Das Gewächshaus” with 3 sentences. ${noCastFound}`);
      expect(await getFilmSentences(await getFilmId(100011))).toEqual([
        { startMs: 20000, endMs: 23000, text: "Das Gewächshaus gehört jetzt dir." },
        { startMs: 80000, endMs: 83000, text: "Ich verkaufe es nicht." },
        { startMs: 135000, endMs: 137000, text: "Dann bleib hier." },
      ]);
    });

    test("asks to start a film reached inside RTL+ that has not started", async ({ page, extension }) => {
      await moveTo(page, "Später mal");
      await expect(page.getByText("Wiedergabe gestoppt")).toBeVisible();

      await extension.clickAction(page);

      await expect(error(page)).toHaveText(
        "Film Tracker could not find the film's stream. Start the film and try again; if it is already playing, reload the page first.",
      );
      expect(await rtlSegmentRequests()).toEqual([]);
      await expectNoFilmsSaved(page);
    });
  });

  test("asks to start the film when its stream has not been loaded", async ({ page, extension }) => {
    await page.goto(players.notStarted);
    await expect(page.getByText("Wiedergabe gestoppt")).toBeVisible();

    await extension.clickAction(page);

    await expect(error(page)).toHaveText(
      "Film Tracker could not find the film's stream. Start the film and try again; if it is already playing, reload the page first.",
    );
    await expectNoFilmsSaved(page);
  });
});

testWithHttpCache(
  "stores the key art, not the RTL+ logo, when the program page was opened shortly before",
  async ({ page, extension }) => {
    await createExtensionKey({ name: "Windows Chrome", key, createdAt: "2026-12-10T09:30:00Z" });
    await configure(page, extension, key);
    // Signed in, the page names the RTL+ logo as its image, and the browser caches it.
    await page.goto(`${rtl}/der-wintergarten-p_100001`);
    await expect(page.getByRole("heading", { name: "Der Wintergarten" })).toBeVisible();
    await play(page, players.film);

    await extension.clickAction(page);

    await expect(message(page)).toHaveText("Saved “Der Wintergarten” with 4 sentences.");
    const posters = await getPosterFiles();
    expect(posters.map(({ path }) => path)).toEqual([await getPosterPath(100001)]);
    expect(posters[0].bytes.equals(await rtlImage(100001))).toBe(true);
  },
);

test("asks to be configured and opens its options when it has no key", async ({ page, context, extension }) => {
  await play(page, players.film);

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
  await play(page, players.film);

  await extension.clickAction(page);

  await expect(error(page)).toHaveText("Capture failed: the extension key is invalid or revoked.");
  const options = nextPage(context);
  await page.getByRole("link", { name: "Open the options" }).click();
  await expect(optionsHeading(await options)).toBeVisible();
  await expectNoFilmsSaved(page);
});

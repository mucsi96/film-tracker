import type { Locator, Page } from "@playwright/test";
import {
  cardLines,
  expectNoSidewaysScrolling,
  filmCard,
  filmCards,
  filmDetails,
  groupText,
  listedTitles,
  openFilmDetails,
  textLines,
} from "../app.ts";
import { createFilm, createGenre, deletePosterFiles, setLearnLanguageSettings } from "../db.ts";
import { expect, test } from "../fixtures.ts";
import { makeLearnLanguageFail, setKnownLemmas } from "../learn-language.ts";
import { openaiRequests } from "../openai.ts";
import { rtlImage } from "../rtl.ts";

const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search" });
const genreSelect = (page: Page) => page.getByRole("combobox", { name: "Genre" });
const fromYear = (page: Page) => page.getByRole("spinbutton", { name: "From year" });
const toYear = (page: Page) => page.getByRole("spinbutton", { name: "To year" });
const sortSelect = (page: Page) => page.getByRole("combobox", { name: "Sort" });
const chosenSort = (page: Page) => sortSelect(page).getByRole("option", { selected: true });
const chooseSort = (page: Page, label: string) => sortSelect(page).selectOption({ label });

test.describe("header", { tag: "@phone" }, () => {
  test("App name leads to the film list", async ({ page }) => {
    await page.goto("/settings/extension-keys");
    const header = page.getByRole("banner");

    await expect(header.getByRole("link")).toHaveText(["Film Tracker"]);
    await expectNoSidewaysScrolling(page);

    await header.getByRole("link", { name: "Film Tracker" }).click();

    await expect(page.getByRole("heading", { name: "Films", level: 1 })).toBeVisible();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("link", { name: "Films", exact: true })).toHaveCount(0);
    await expectNoSidewaysScrolling(page);
  });
});

test.describe("film list", () => {
  test("lists captured films, most recently captured first", async ({ page }) => {
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction", "Action"],
      cast: ["Timothée Chalamet", "Rebecca Ferguson"],
      description: "Paul Atreides reist nach Arrakis.",
      durationSeconds: 9300,
    });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], durationSeconds: 6120 });

    await page.goto("/");

    await expect
      .poll(() => cardLines(page))
      .toEqual([
        ["16 Blocks", "2006 · 1 h 42 min", "Action", "No words. Capture the film again to list its words."],
        ["Dune", "2021 · 2 h 35 min", "Science Fiction, Action", "No words. Capture the film again to list its words."],
      ]);
  });

  test("Cast and description are left to the details", async ({ page }) => {
    await createFilm({
      title: "16 Blocks",
      year: 2006,
      genres: ["Action"],
      cast: ["Bruce Willis"],
      description: "Ein Polizist soll einen Zeugen 16 Blocks weit bringen.",
    });

    await page.goto("/");

    const card = filmCard(page, "16 Blocks");
    await expect(card).toBeVisible();
    await expect(card).not.toContainText("Bruce Willis");
    await expect(card).not.toContainText("Ein Polizist");
  });

  test("explains that films are added with the browser extension when there are none", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "No films yet" })).toBeVisible();
    await expect(page.getByText(/added with the Film Tracker browser extension/)).toBeVisible();
  });
});

test.describe("posters", { tag: "@phone" }, () => {
  /** Checks that the box is as wide as the card inside its border, at least 192 px, at the 1200 × 630 ratio. */
  async function expectPosterSize(box: Locator, card: Locator): Promise<void> {
    const cardWidth = await card.evaluate((element) => element.clientWidth);
    const size = await box.boundingBox();
    expect(Math.abs((size?.width ?? 0) - cardWidth)).toBeLessThanOrEqual(1);
    expect(size?.width).toBeGreaterThanOrEqual(192);
    expect(Math.abs((size?.height ?? 0) - ((size?.width ?? 0) * 21) / 40)).toBeLessThanOrEqual(1);
  }

  test("Poster is shown at the larger size", async ({ page }) => {
    // Any real JPEG does; the mock RTL+ serves a 40×60 one.
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], poster: await rtlImage(100001) });

    await page.goto("/");

    const dune = filmCard(page, "Dune");
    const poster = dune.getByRole("img", { name: "Poster", exact: true });
    await expect(poster).toHaveJSProperty("naturalWidth", 40);
    await expect(dune.getByRole("img", { name: "No poster" })).toHaveCount(0);
    await expectPosterSize(poster, dune);
  });

  test("Placeholder matches the poster size", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");

    const card = filmCard(page, "16 Blocks");
    const placeholderIcon = card.getByRole("img", { name: "No poster" });
    await expect(placeholderIcon).toBeVisible();
    // The placeholder's accessible image is its icon; the box around it has the size.
    await expectPosterSize(placeholderIcon.locator(".."), card);
  });

  test("shows the placeholder when a poster cannot be loaded", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], poster: await rtlImage(100001) });
    await deletePosterFiles();

    await page.goto("/");

    const dune = filmCard(page, "Dune");
    await expect(dune.getByRole("img", { name: "No poster" })).toBeVisible();
    await expect(dune.getByRole("img", { name: "Poster", exact: true })).toHaveCount(0);
  });
});

test.describe("Film list fits the screen", { tag: "@phone" }, () => {
  /** Five films as RTL+ captures them, with long German titles, five cast members and long descriptions. */
  async function createLongFilms(): Promise<void> {
    for (const title of [
      "The Royal Nanny - Ein königlicher Geheimauftrag",
      "Christmas Love Letter - Ein Liebesbrief zu Weihnachten",
      "Die Weihnachtsgeschichte der Familienzusammenführung",
      "Ein Prinz zu Weihnachten - Eine königliche Hochzeit",
      "Liebe auf den ersten Blick - Verliebt in Kopenhagen",
    ]) {
      await createFilm({
        title,
        year: 2019,
        genres: ["Romantik", "Komödie", "Familie"],
        durationSeconds: 4920,
        poster: await rtlImage(100001),
        cast: ["Ashley Newbrough", "Tilky Jones", "Chanté Bowser", "Jackie Prucha", "Ben VanderMey"],
        description:
          "Die Beziehungsberaterin Amalie Hess erhält einen ununterschriebenen Liebesbrief in einer " +
          "Weihnachtskarte, der sie dazu veranlasst, in ihre Heimatstadt zurückzukehren. Sie ist entschlossen, " +
          "das Geheimnis um den Absender des Briefes zu lüften. Dabei hofft sie, nicht nur das Rätsel zu lösen, " +
          "sondern auch die wahre Liebe zu entdecken.",
      });
    }
  }

  /** The left and top edge of each card, in the listed order. */
  async function cardPositions(page: Page): Promise<{ x: number; y: number }[]> {
    return Promise.all(
      (await filmCards(page).all()).map(async (card) => {
        const box = await card.boundingBox();
        return { x: Math.round(box?.x ?? 0), y: Math.round(box?.y ?? 0) };
      }),
    );
  }

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("Phone", async ({ page }) => {
      await createLongFilms();

      await page.goto("/");

      await expect(filmCards(page)).toHaveCount(5);
      const positions = await cardPositions(page);
      expect(new Set(positions.map(({ x }) => x)).size).toBe(1);
      expect(new Set(positions.map(({ y }) => y)).size).toBe(5);
      await expectNoSidewaysScrolling(page);
    });
  });

  test.describe("on a desktop", () => {
    test.use({ viewport: { width: 1400, height: 900 } });

    test("Desktop", async ({ page }) => {
      await createLongFilms();

      await page.goto("/");

      await expect(filmCards(page)).toHaveCount(5);
      const positions = await cardPositions(page);
      const firstRow = positions.filter(({ y }) => y === positions[0].y);
      expect(firstRow.length).toBeGreaterThanOrEqual(3);
      expect(new Set(firstRow.map(({ x }) => x)).size).toBe(firstRow.length);
      await expectNoSidewaysScrolling(page);
    });
  });
});

test.describe("film details", () => {
  test("Opening a film", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(["zeit"]);
    await createFilm({
      title: "16 Blocks",
      year: 2006,
      genres: ["Action"],
      durationSeconds: 6120,
      cast: ["Bruce Willis", "Mos Def"],
      description: "Ein Polizist soll einen Zeugen 16 Blocks weit bringen.",
      lemmas: { zeit: 3, abend: 5 },
    });

    await page.goto("/");
    const details = await openFilmDetails(page, "16 Blocks");

    expect(await textLines(details)).toEqual([
      "16 Blocks",
      "2006 · 1 h 42 min",
      "Action",
      "Status",
      "Not watched",
      "Watching",
      "Watched",
      "Open on RTL+",
      "Known words",
      "50% known",
      "1 of 2 words",
      "Download unknown words",
      "Cast",
      "Bruce Willis, Mos Def",
      "Ein Polizist soll einen Zeugen 16 Blocks weit bringen.",
      "Close",
    ]);
    await expect(details.getByRole("meter", { name: "Known words" })).toHaveAttribute("aria-valuenow", "50");
    await expect(details.getByRole("img", { name: "No poster" })).toBeVisible();
    expect(new URL(page.url()).searchParams.get("film")).not.toBeNull();
  });

  test("opens from the poster", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], poster: await rtlImage(100001) });

    await page.goto("/");
    const card = filmCard(page, "Dune");
    const poster = card.getByRole("img", { name: "Poster", exact: true });
    await expect(poster).toHaveJSProperty("naturalWidth", 40);
    // The title's link covers the whole card, so a click on the poster lands on it.
    const box = await poster.boundingBox();
    await page.mouse.click((box?.x ?? 0) + 20, (box?.y ?? 0) + 20);

    await expect(filmDetails(page, "Dune")).toBeVisible();
  });

  test("Film whose cast was not found", async ({ page }) => {
    await createFilm({ title: "Im Nebel", year: 2020, genres: ["Drama"], castLookup: "not_found" });

    await page.goto("/");
    const details = await openFilmDetails(page, "Im Nebel");

    expect(await groupText(details, "Cast")).toBe("No cast found on TMDB.");
  });

  test("says that the cast lookup did not finish and that capturing the film again retries it", async ({ page }) => {
    // Saved by a capture, but the API stopped before its cast lookup finished.
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], castLookup: "pending" });

    await page.goto("/");
    const details = await openFilmDetails(page, "16 Blocks");

    expect(await groupText(details, "Cast")).toBe("Cast lookup did not finish. Capture the film again to retry.");
  });

  for (const how of ["the close button", "Escape"]) {
    test(`Closing the details with ${how}`, async ({ page }) => {
      await createFilm({ title: "Dune", year: 2021, genres: ["Action"] });
      await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
      await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

      await page.goto("/");
      await chooseSort(page, "Oldest");
      await genreSelect(page).selectOption("Action");
      await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Dune"]);
      const details = await openFilmDetails(page, "16 Blocks");

      if (how === "Escape") {
        await page.keyboard.press("Escape");
      } else {
        await details.getByRole("button", { name: "Close" }).click();
      }

      await expect(details).toBeHidden();
      await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Dune"]);
      await expect(chosenSort(page)).toHaveText("Oldest");
      await expect(genreSelect(page)).toHaveValue("Action");
      expect(new URL(page.url()).searchParams.get("film")).toBeNull();
    });
  }
});

test.describe("Open film is kept in the URL", () => {
  test("Back closes the details", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");
    const details = await openFilmDetails(page, "16 Blocks");

    await page.goBack();

    await expect(details).toBeHidden();
    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks"]);
    await expect(page).toHaveURL("/");
  });

  test("Reload keeps the details open", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], cast: ["Bruce Willis"] });

    await page.goto("/");
    await openFilmDetails(page, "16 Blocks");

    await page.reload();

    const details = filmDetails(page, "16 Blocks");
    await expect(details).toBeVisible();
    expect(await groupText(details, "Cast")).toBe("Bruce Willis");

    // Closing still leads back to the list's own entry.
    await details.getByRole("button", { name: "Close" }).click();
    await expect(details).toBeHidden();
    await expect(page).toHaveURL("/");
  });

  test("A shared link opens the details, and closing them stays on the list", async ({ page }) => {
    const { id } = await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto(`/?sort=oldest&film=${id}`);
    const details = filmDetails(page, "16 Blocks");
    await expect(details).toBeVisible();

    await details.getByRole("button", { name: "Close" }).click();

    await expect(details).toBeHidden();
    await expect(page).toHaveURL("/?sort=oldest");
    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks"]);
  });

  test("Film that is not listed", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/?film=00000000-0000-0000-0000-000000000000");

    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks"]);
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("Film details open the film's RTL+ detail page", () => {
  // No test reaches the real RTL+: every page there is answered with an empty one.
  test.beforeEach(async ({ context }) => {
    await context.route("https://plus.rtl.de/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>RTL+</title>" }),
    );
  });

  // Films are stored with the player page they were captured from, so this
  // also covers films captured before detail URLs.
  test("Opening RTL+", async ({ page }) => {
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      rtlUrl: "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002",
    });

    await page.goto("/");
    const details = await openFilmDetails(page, "Dune");
    const [popup] = await Promise.all([
      page.context().waitForEvent("page"),
      details.getByRole("link", { name: "Open on RTL+ (opens in a new tab)" }).click(),
    ]);
    await popup.waitForLoadState();

    expect(popup.url()).toBe("https://plus.rtl.de/video-tv/filme/dune-p_1001");
    await expect(details).toBeVisible();
  });
});

test.describe("details size", { tag: "@phone" }, () => {
  test.describe("on a phone", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("Details on a phone", async ({ page }) => {
      await createFilm({
        title: "Christmas Love Letter - Ein Liebesbrief zu Weihnachten",
        year: 2019,
        genres: ["Romantik", "Komödie", "Familie"],
        cast: ["Ashley Newbrough", "Tilky Jones", "Chanté Bowser", "Jackie Prucha", "Ben VanderMey"],
        description: "Die Beziehungsberaterin Amalie Hess erhält einen ununterschriebenen Liebesbrief.",
      });

      await page.goto("/");
      const details = await openFilmDetails(page, "Christmas Love Letter - Ein Liebesbrief zu Weihnachten");

      await expect.poll(() => details.boundingBox()).toEqual({ x: 0, y: 0, width: 375, height: 812 });
      await expectNoSidewaysScrolling(page);
    });
  });

  test.describe("on a desktop", () => {
    test.use({ viewport: { width: 1400, height: 900 } });

    test("Details beside the list on a wider screen", async ({ page }) => {
      await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

      await page.goto("/");
      const details = await openFilmDetails(page, "Dune");

      // 30rem wide, along the right edge, at full height.
      await expect.poll(() => details.boundingBox()).toEqual({ x: 920, y: 0, width: 480, height: 900 });
    });
  });
});

test.describe("Film details offer the unknown words for download", () => {
  const downloadLink = (details: Locator) => details.getByRole("link", { name: "Download unknown words" });

  test("Downloading the unknown words", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(["gehen"]);
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      lemmas: { zeit: 3, ähnlich: 1, abend: 5, gehen: 2 },
    });

    await page.goto("/");
    const details = await openFilmDetails(page, "Dune");
    const [download] = await Promise.all([page.waitForEvent("download"), downloadLink(details).click()]);

    expect(download.suggestedFilename()).toBe("Dune - unknown words.csv");
    const content = await download.createReadStream().then((stream) => stream.toArray());
    expect(Buffer.concat(content).toString("utf-8")).toBe("lemma,occurrences\nabend,5\nähnlich,1\nzeit,3\n");
    await expect(details).toBeVisible();
  });

  test("Articles are not in the downloaded unknown words", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      lemmas: { der: 300, ein: 120, kein: 9, schwert: 2 },
    });

    await page.goto("/");
    const details = await openFilmDetails(page, "Dune");
    const [download] = await Promise.all([page.waitForEvent("download"), downloadLink(details).click()]);

    const content = await download.createReadStream().then((stream) => stream.toArray());
    expect(Buffer.concat(content).toString("utf-8")).toBe("lemma,occurrences\nkein,9\nschwert,2\n");
  });

  test("Learn Language not set up", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3 } });

    await page.goto("/");
    const details = await openFilmDetails(page, "Dune");

    await expect(details.getByRole("link", { name: "Choose Learn Language source groups in Settings" })).toBeVisible();
    await expect(downloadLink(details)).toHaveCount(0);
  });

  test("No lemmas, no download", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    await page.goto("/");
    const details = await openFilmDetails(page, "Dune");

    expect(await groupText(details, "Known words")).toBe("No words. Capture the film again to list its words.");
    await expect(downloadLink(details)).toHaveCount(0);
  });

  test("offers no download while Learn Language cannot be reached", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await makeLearnLanguageFail();
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3 } });

    await page.goto("/");
    const details = await openFilmDetails(page, "Dune");

    expect(await groupText(details, "Known words")).toBe("Known words unavailable");
    await expect(downloadLink(details)).toHaveCount(0);
  });
});

test.describe("known words", () => {
  const knownWordsOf = (page: Page, title: string) => groupText(filmCard(page, title), "Known words");

  /** `count` distinct lemmas, "wort1", "wort2" and so on, each once. */
  const lemmas = (count: number) =>
    Object.fromEntries(Array.from({ length: count }, (_, i) => [`wort${i + 1}`, 1]));
  /** The first `count` of `lemmas`. */
  const firstLemmas = (count: number) => Object.keys(lemmas(count));

  test("Part of the words known", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(firstLemmas(1245));
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: lemmas(2000) });

    await page.goto("/");

    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("62% known\n1,245 of 2,000 words");
    const meter = filmCard(page, "Dune").getByRole("meter", { name: "Known words" });
    await expect(meter).toHaveAttribute("aria-valuenow", "62");
  });

  test("Percentage is rounded down", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(firstLemmas(999));
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: lemmas(1000) });

    await page.goto("/");

    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("99% known\n999 of 1,000 words");
    await expect(page.getByRole("meter", { name: "Known words" })).toHaveAttribute("aria-valuenow", "99");
  });

  test("Film without lemmas", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    await page.goto("/");

    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("No words. Capture the film again to list its words.");
    await expect(page.getByRole("meter", { name: "Known words" })).toHaveCount(0);
  });

  for (const { name, known } of [
    { name: "Known articles do not raise the known share", known: ["der", "ein", "gehen"] },
    { name: "Unknown articles do not lower the known share", known: ["gehen"] },
  ]) {
    test(name, async ({ page }) => {
      await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
      await setKnownLemmas(known);
      await createFilm({
        title: "Dune",
        year: 2021,
        genres: ["Science Fiction"],
        lemmas: { der: 300, ein: 120, gehen: 20, schwert: 2 },
      });

      await page.goto("/");

      await expect.poll(() => knownWordsOf(page, "Dune")).toBe("50% known\n1 of 2 words");
    });
  }

  test("Film stored with articles", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(["gehen"]);
    // Stored with its articles, as a capture before they were left out did.
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      lemmas: { der: 300, gehen: 20, schwert: 2 },
    });

    await page.goto("/");

    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("50% known\n1 of 2 words");
    expect(await openaiRequests()).toEqual([]);
  });

  test("Only articles", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { der: 3, ein: 1 } });

    await page.goto("/");

    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("No words. Capture the film again to list its words.");
  });

  test("Learn Language not set up", async ({ page }) => {
    await setKnownLemmas(["zeit"]);
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3, abend: 5 } });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");

    await expect
      .poll(() => knownWordsOf(page, "Dune"))
      .toBe("Choose Learn Language source groups in Settings");
    expect(await knownWordsOf(page, "16 Blocks")).toBe("No words. Capture the film again to list its words.");
    await filmCard(page, "Dune")
      .getByRole("link", { name: "Choose Learn Language source groups in Settings" })
      .click();
    await expect(page).toHaveURL("/settings/learn-language");
    await expect(page.getByRole("heading", { name: "Learn Language", level: 1 })).toBeVisible();
  });

  test("Learn Language cannot be reached", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await makeLearnLanguageFail();
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3, abend: 5 } });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");

    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Dune"]);
    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("Known words unavailable");
    expect(await knownWordsOf(page, "16 Blocks")).toBe("No words. Capture the film again to list its words.");
    await expect(page.getByRole("meter", { name: "Known words" })).toHaveCount(0);
  });
});

test.describe("search", () => {
  test("narrows the list by title", async ({ page }) => {
    await createFilm({
      title: "The Royal Nanny - Ein königlicher Geheimauftrag",
      year: 2022,
      genres: ["Romantik"],
    });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    await page.goto("/");
    await searchBox(page).fill("royal");

    await expect.poll(() => listedTitles(page)).toEqual(["The Royal Nanny - Ein königlicher Geheimauftrag"]);
  });

  test("searches once typing pauses, not on every keystroke", async ({ page }) => {
    await createFilm({ title: "The Royal Nanny", year: 2022, genres: ["Romantik"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await page.goto("/");
    await expect.poll(() => listedTitles(page)).toEqual(["Dune", "The Royal Nanny"]);
    const searchedFor: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/films") searchedFor.push(url.searchParams.get("q") ?? "");
    });

    await searchBox(page).pressSequentially("royal", { delay: 50 });

    await expect.poll(() => listedTitles(page)).toEqual(["The Royal Nanny"]);
    expect(searchedFor).toEqual(["royal"]);
    expect(new URL(page.url()).searchParams.get("q")).toBe("royal");
  });

  test("finds a film by an actor's name", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], cast: ["Bruce Willis"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], cast: ["Zendaya"] });

    await page.goto("/");
    await searchBox(page).fill("willis");

    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks"]);
  });

  test("finds a film by its description, ignoring case", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], description: "Ein Wüstenplanet." });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], description: "Ein Zeuge in New York." });

    await page.goto("/");
    await searchBox(page).fill("WÜSTEN");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });

  test("treats wildcard characters as plain text", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "100% Wolf", year: 2020, genres: ["Animation"] });

    await page.goto("/");
    await searchBox(page).fill("0%");

    await expect.poll(() => listedTitles(page)).toEqual(["100% Wolf"]);

    await searchBox(page).fill("_");

    await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();
  });

  test("shows that no films match and clears the search", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    await page.goto("/");
    await searchBox(page).fill("titanic");

    await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();
    await expect(page.getByText("No film matches these filters.")).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();

    await expect(searchBox(page)).toHaveValue("");
    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });
});

test.describe("sort", () => {
  // Captured in this order, so the default order is the reverse.
  async function createFilms(): Promise<void> {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });
  }

  test("Default sort", async ({ page }) => {
    await createFilms();

    await page.goto("/");

    await expect(chosenSort(page)).toHaveText("Recently captured");
    await expect(sortSelect(page).getByRole("option")).toHaveText([
      "Recently captured",
      "Newest",
      "Oldest",
      "Most known",
      "Least known",
    ]);
    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Heidi", "Dune"]);
  });

  test("Newest first", async ({ page }) => {
    await createFilms();

    await page.goto("/");
    await chooseSort(page, "Newest");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune", "Heidi", "16 Blocks"]);
  });

  test("Oldest first", async ({ page }) => {
    await createFilms();

    await page.goto("/");
    await chooseSort(page, "Oldest");

    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Heidi", "Dune"]);
  });

  test("Back to the default order", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    await page.goto("/");
    await chooseSort(page, "Oldest");
    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Heidi", "Dune"]);
    await chooseSort(page, "Recently captured");

    await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "Dune", "16 Blocks"]);
  });

  test.describe("by known share", () => {
    // 30% and 62% known, and one film without lemmas; captured so that the
    // default order differs from both known orders.
    async function createFilmsWithShares(): Promise<void> {
      await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
      const words = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);
      const lemmas = (...lists: string[][]) => Object.fromEntries(lists.flat().map((lemma) => [lemma, 1]));
      await setKnownLemmas(words("known", 62));
      await createFilm({
        title: "16 Blocks",
        year: 2006,
        genres: ["Action"],
        lemmas: lemmas(words("known", 62), words("unknown", 38)),
      });
      await createFilm({
        title: "Dune",
        year: 2021,
        genres: ["Science Fiction"],
        lemmas: lemmas(words("known", 30), words("unknown", 70)),
      });
      await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
    }

    test("Most known first", async ({ page }) => {
      await createFilmsWithShares();

      await page.goto("/");
      await chooseSort(page, "Most known");

      await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Dune", "Heidi"]);
      await expect(filmCard(page, "Dune")).toContainText("30% known");
    });

    test("Least known first", async ({ page }) => {
      await createFilmsWithShares();

      await page.goto("/");
      await chooseSort(page, "Least known");

      await expect.poll(() => listedTitles(page)).toEqual(["Dune", "16 Blocks", "Heidi"]);
    });

    test("Sorting by known share ignores articles", async ({ page }) => {
      await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
      await setKnownLemmas(["der", "ein", "gehen", "abend", "befehl"]);
      await createFilm({
        title: "Heidi",
        year: 2015,
        genres: ["Familie"],
        lemmas: { abend: 1, befehl: 1, zeit: 1 },
      });
      await createFilm({
        title: "Dune",
        year: 2021,
        genres: ["Science Fiction"],
        lemmas: { der: 300, ein: 120, gehen: 20, schwert: 2 },
      });

      await page.goto("/");
      await chooseSort(page, "Most known");

      await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "Dune"]);
      await expect(filmCard(page, "Heidi")).toContainText("66% known");
      await expect(filmCard(page, "Dune")).toContainText("50% known");
    });

    test("Known sorts need Learn Language", async ({ page }) => {
      await createFilms();

      await page.goto("/");

      await expect(sortSelect(page).getByRole("option", { disabled: true })).toHaveText([
        "Most known",
        "Least known",
      ]);
      await chooseSort(page, "Newest");
      await expect.poll(() => listedTitles(page)).toEqual(["Dune", "Heidi", "16 Blocks"]);
    });
  });

  test("Address from before the language level was removed", async ({ page }) => {
    await createFilms();

    await page.goto("/?sort=easiest&level=B1");

    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Heidi", "Dune"]);
    await expect(chosenSort(page)).toHaveText("Recently captured");
  });

  test("clearing the filters empties them and keeps the sort", async ({ page }) => {
    await createFilms();

    await page.goto("/");
    await chooseSort(page, "Oldest");
    await genreSelect(page).selectOption("Action");
    await fromYear(page).fill("2000");
    await searchBox(page).fill("zzz");
    await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();

    await expect(searchBox(page)).toHaveValue("");
    await expect(genreSelect(page)).toHaveValue("");
    await expect(fromYear(page)).toHaveValue("");
    await expect(toYear(page)).toHaveValue("");
    await expect.poll(() => listedTitles(page)).toEqual(["16 Blocks", "Heidi", "Dune"]);
    await expect(chosenSort(page)).toHaveText("Oldest");
  });
});

test.describe("year range filter", () => {
  async function createFilmsOfYears(): Promise<void> {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
  }

  test("lists the films from the first year to the last, both included", async ({ page }) => {
    await createFilmsOfYears();

    await page.goto("/");
    await fromYear(page).fill("2006");
    await toYear(page).fill("2015");

    await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "16 Blocks"]);
  });

  test("lists the films from a year on when only that is set", async ({ page }) => {
    await createFilmsOfYears();

    await page.goto("/");
    await fromYear(page).fill("2015");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune", "Heidi"]);
  });

  test("shows that no films match a range without films and clears it", async ({ page }) => {
    await createFilmsOfYears();

    await page.goto("/");
    await fromYear(page).fill("2022");
    await toYear(page).fill("2030");

    await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();

    await expect(fromYear(page)).toHaveValue("");
    await expect(toYear(page)).toHaveValue("");
    await expect.poll(() => listedTitles(page)).toEqual(["Dune", "Heidi", "16 Blocks"]);
  });

  test("combines with the genre", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Action"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    await page.goto("/");
    await genreSelect(page).selectOption("Action");
    await fromYear(page).fill("2010");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });

  test("Reload keeps the sort and years", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Heidi", year: 2008, genres: ["Familie"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });
    await createFilm({ title: "Bibi", year: 2004, genres: ["Familie"] });

    await page.goto("/");
    await chooseSort(page, "Oldest");
    await fromYear(page).fill("2000");
    await toYear(page).fill("2010");
    await expect.poll(() => listedTitles(page)).toEqual(["Bibi", "16 Blocks", "Heidi"]);

    await page.reload();

    await expect(chosenSort(page)).toHaveText("Oldest");
    await expect(fromYear(page)).toHaveValue("2000");
    await expect(toYear(page)).toHaveValue("2010");
    await expect.poll(() => listedTitles(page)).toEqual(["Bibi", "16 Blocks", "Heidi"]);
  });
});

test.describe("genre filter", () => {
  test("offers the genres of captured films, sorted", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "The Royal Nanny", year: 2022, genres: ["Romantik"] });

    await page.goto("/");

    await expect(genreSelect(page).getByRole("option")).toHaveText([
      "All genres",
      "Action",
      "Romantik",
      "Science Fiction",
    ]);
  });

  test("does not offer a genre no film has any more", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createGenre("Abenteuer");

    await page.goto("/");

    await expect(genreSelect(page).getByRole("option")).toHaveText(["All genres", "Science Fiction"]);
  });

  test("lists only the films with the selected genre", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "The Royal Nanny", year: 2022, genres: ["Romantik"] });

    await page.goto("/");
    await genreSelect(page).selectOption("Action");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });

  test("combines with the search text", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");
    await genreSelect(page).selectOption("Action");
    await searchBox(page).fill("dune");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });

  test("keeps the genre and the search after a reload", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "Dune - Der Wüstenplanet", year: 1984, genres: ["Science Fiction"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");
    await genreSelect(page).selectOption("Action");
    await searchBox(page).fill("dune");
    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);

    await page.reload();

    await expect(genreSelect(page)).toHaveValue("Action");
    await expect(searchBox(page)).toHaveValue("dune");
    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });
});

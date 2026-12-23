import type { Locator, Page } from "@playwright/test";
import { expectNoSidewaysScrolling, listedTitles, tableData } from "../app.ts";
import { createFilm, createGenre, deletePosterFiles, setLearnLanguageSettings } from "../db.ts";
import { expect, test } from "../fixtures.ts";
import { makeLearnLanguageFail, setKnownLemmas } from "../learn-language.ts";
import { rtlImage } from "../rtl.ts";

const filmTable = (page: Page) => page.getByRole("table");
const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search" });
const genreSelect = (page: Page) => page.getByRole("combobox", { name: "Genre" });
const levelSelect = (page: Page) => page.getByRole("combobox", { name: "Language level" });
const fromYear = (page: Page) => page.getByRole("spinbutton", { name: "From year" });
const toYear = (page: Page) => page.getByRole("spinbutton", { name: "To year" });
const columnHeader = (page: Page, name: string) => filmTable(page).getByRole("columnheader", { name });
const sortButton = (page: Page, name: string) => columnHeader(page, name).getByRole("button", { name });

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
      vocabulary95: 3179,
      vocabulary98: 11202,
    });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], durationSeconds: 6120 });

    await page.goto("/");

    await expect
      .poll(() => tableData(filmTable(page)))
      .toEqual([
        {
          Poster: "",
          Title: "16 Blocks",
          Year: "2006",
          Genres: "Action",
          Duration: "1 h 42 min",
          "Language level": "Not scored. Capture the film again to score it.",
          "Known words": "No words. Capture the film again to list its words.",
          Cast: "",
          Description: "",
        },
        {
          Poster: "",
          Title: "Dune",
          Year: "2021",
          Genres: "Science Fiction, Action",
          Duration: "2 h 35 min",
          "Language level": "B1 · 95% at 3,179 words · 98% at 11,202 words",
          "Known words": "No words. Capture the film again to list its words.",
          Cast: "Timothée Chalamet, Rebecca Ferguson",
          Description: "Paul Atreides reist nach Arrakis.",
        },
      ]);
  });

  test("shows each film's poster, or a placeholder for a film without one", async ({ page }) => {
    // Any real JPEG does; the mock RTL+ serves a 40×60 one.
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], poster: await rtlImage(100001) });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");

    const dune = page.getByRole("row", { name: /Dune/ });
    const poster = dune.getByRole("img", { name: "Poster", exact: true });
    await expect(poster).toHaveJSProperty("naturalWidth", 40);
    await expect(dune.getByRole("img", { name: "No poster" })).toHaveCount(0);
    const placeholderIcon = page.getByRole("row", { name: /16 Blocks/ }).getByRole("img", { name: "No poster" });
    await expect(placeholderIcon).toBeVisible();

    // 192 px wide at the key art's 1200 × 630 ratio, whatever the image's own size.
    // The placeholder's accessible image is its icon; the box around it has the size.
    for (const box of [await poster.boundingBox(), await placeholderIcon.locator("..").boundingBox()]) {
      expect(box?.width).toBeCloseTo(192, 0);
      expect(Math.abs((box?.height ?? 0) - 100.8)).toBeLessThanOrEqual(1);
    }
  });

  test("keeps posters 192 px wide next to long film details", async ({ page }) => {
    // Films as RTL+ captures them: long titles, five cast members and long
    // descriptions, all with a poster. These columns compete for the table's
    // width, and no placeholder holds the poster column open.
    for (const title of [
      "The Royal Nanny - Ein königlicher Geheimauftrag",
      "Christmas Love Letter - Ein Liebesbrief zu Weihnachten",
    ]) {
      await createFilm({
        title,
        year: 2019,
        genres: ["Romantik"],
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

    await page.goto("/");

    const posters = page.getByRole("img", { name: "Poster", exact: true });
    await expect(posters).toHaveCount(2);
    for (const poster of await posters.all()) {
      await expect(poster).toHaveJSProperty("naturalWidth", 40);
      expect((await poster.boundingBox())?.width).toBeCloseTo(192, 0);
    }
  });

  test("shows the placeholder when a poster cannot be loaded", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], poster: await rtlImage(100001) });
    await deletePosterFiles();

    await page.goto("/");

    const dune = page.getByRole("row", { name: /Dune/ });
    await expect(dune.getByRole("img", { name: "No poster" })).toBeVisible();
    await expect(dune.getByRole("img", { name: "Poster", exact: true })).toHaveCount(0);
  });

  test("says that the cast lookup did not finish and that capturing the film again retries it", async ({ page }) => {
    // Saved by a capture, but the API stopped before its cast lookup finished.
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], castLookup: "pending" });

    await page.goto("/");

    await expect
      .poll(async () => (await tableData(filmTable(page))).map(({ Title, Cast }) => ({ Title, Cast })))
      .toEqual([{ Title: "16 Blocks", Cast: "Cast lookup did not finish. Capture the film again to retry." }]);
  });

  test("explains that films are added with the browser extension when there are none", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "No films yet" })).toBeVisible();
    await expect(page.getByText(/added with the Film Tracker browser extension/)).toBeVisible();
  });
});

test.describe("RTL+ links", () => {
  const playerPage = "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002";
  const detailPage = "https://plus.rtl.de/video-tv/filme/dune-p_1001";

  // No test reaches the real RTL+: every page there is answered with an empty one.
  test.beforeEach(async ({ context }) => {
    await context.route("https://plus.rtl.de/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>RTL+</title>" }),
    );
  });

  /** Clicks the link and returns the URL of the tab it opened, checking that the list stays open. */
  async function openedUrl(page: Page, link: Locator): Promise<string> {
    const [popup] = await Promise.all([page.context().waitForEvent("page"), link.click()]);
    await popup.waitForLoadState();
    await expect(filmTable(page)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/");
    return popup.url();
  }

  test("clicking the title opens the film's RTL+ detail page in a new tab", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], rtlUrl: playerPage });

    await page.goto("/");
    // The poster links to the same page; the title link is the one showing the title.
    const title = page
      .getByRole("row", { name: /Dune/ })
      .getByRole("link", { name: "Dune (opens RTL+ in a new tab)" })
      .filter({ hasText: "Dune" });

    expect(await openedUrl(page, title)).toBe(detailPage);
  });

  test("clicking the poster opens the film's RTL+ detail page in a new tab", async ({ page }) => {
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      rtlUrl: playerPage,
      poster: await rtlImage(100001),
    });

    await page.goto("/");
    const poster = page.getByRole("row", { name: /Dune/ }).getByRole("img", { name: "Poster", exact: true });

    expect(await openedUrl(page, poster)).toBe(detailPage);
  });

  test("clicking the placeholder of a film without a poster opens its RTL+ detail page", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], rtlUrl: playerPage });

    await page.goto("/");
    const placeholder = page.getByRole("row", { name: /Dune/ }).getByRole("img", { name: "No poster" });

    expect(await openedUrl(page, placeholder)).toBe(detailPage);
  });
});

test.describe("word list download", () => {
  test("Downloading the word list", async ({ page }) => {
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      lemmas: { zeit: 3, ähnlich: 1, abend: 5 },
    });

    await page.goto("/");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("row", { name: /Dune/ }).getByRole("link", { name: "Download words" }).click(),
    ]);

    expect(download.suggestedFilename()).toBe("Dune.csv");
    const content = await download.createReadStream().then((stream) => stream.toArray());
    expect(Buffer.concat(content).toString("utf-8")).toBe("lemma,occurrences\nabend,5\nähnlich,1\nzeit,3\n");
  });

  test("No lemmas, no download", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3 } });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");

    await expect(page.getByRole("row", { name: /Dune/ }).getByRole("link", { name: "Download words" })).toBeVisible();
    await expect(page.getByRole("row", { name: /16 Blocks/ }).getByRole("link", { name: "Download words" })).toHaveCount(0);
  });
});

test.describe("known words", () => {
  const knownWordsOf = async (page: Page, title: string) =>
    (await tableData(filmTable(page))).find((film) => film.Title === title)?.["Known words"];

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

    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("62% known\n1,245 of 2,000 words\nDownload words");
    const meter = page.getByRole("row", { name: /Dune/ }).getByRole("meter", { name: "Known words" });
    await expect(meter).toHaveAttribute("aria-valuenow", "62");
  });

  test("Percentage is rounded down", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await setKnownLemmas(firstLemmas(999));
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: lemmas(1000) });

    await page.goto("/");

    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("99% known\n999 of 1,000 words\nDownload words");
    await expect(page.getByRole("meter", { name: "Known words" })).toHaveAttribute("aria-valuenow", "99");
  });

  test("Film without lemmas", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    await page.goto("/");

    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("No words. Capture the film again to list its words.");
    await expect(page.getByRole("meter", { name: "Known words" })).toHaveCount(0);
  });

  test("Learn Language not set up", async ({ page }) => {
    await setKnownLemmas(["zeit"]);
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3, abend: 5 } });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");

    await expect
      .poll(() => knownWordsOf(page, "Dune"))
      .toBe("Choose Learn Language source groups in Settings\nDownload words");
    expect(await knownWordsOf(page, "16 Blocks")).toBe("No words. Capture the film again to list its words.");
    await page
      .getByRole("row", { name: /Dune/ })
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

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Dune"]);
    await expect.poll(() => knownWordsOf(page, "Dune")).toBe("Known words unavailable\nDownload words");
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

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["The Royal Nanny - Ein königlicher Geheimauftrag"]);
  });

  test("searches once typing pauses, not on every keystroke", async ({ page }) => {
    await createFilm({ title: "The Royal Nanny", year: 2022, genres: ["Romantik"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await page.goto("/");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune", "The Royal Nanny"]);
    const searchedFor: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/films") searchedFor.push(url.searchParams.get("q") ?? "");
    });

    await searchBox(page).pressSequentially("royal", { delay: 50 });

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["The Royal Nanny"]);
    expect(searchedFor).toEqual(["royal"]);
    expect(new URL(page.url()).searchParams.get("q")).toBe("royal");
  });

  test("finds a film by an actor's name", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], cast: ["Bruce Willis"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], cast: ["Zendaya"] });

    await page.goto("/");
    await searchBox(page).fill("willis");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks"]);
  });

  test("finds a film by its description, ignoring case", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], description: "Ein Wüstenplanet." });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], description: "Ein Zeuge in New York." });

    await page.goto("/");
    await searchBox(page).fill("WÜSTEN");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);
  });

  test("treats wildcard characters as plain text", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "100% Wolf", year: 2020, genres: ["Animation"] });

    await page.goto("/");
    await searchBox(page).fill("0%");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["100% Wolf"]);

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
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);
  });
});

test.describe("sort", () => {
  // Captured in this order, so the default order is the reverse.
  async function createScoredFilms(): Promise<void> {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], vocabulary95: 3179, vocabulary98: 11202 });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], vocabulary95: 2100, vocabulary98: 7400 });
  }

  test("lists the easiest films first and unscored films last", async ({ page }) => {
    await createScoredFilms();

    await page.goto("/");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Heidi", "Dune"]);
    await sortButton(page, "Language level").click();

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Dune", "Heidi"]);
  });

  test("lists the hardest films first and unscored films last", async ({ page }) => {
    await createScoredFilms();

    await page.goto("/");
    await sortButton(page, "Language level").click();
    await expect(columnHeader(page, "Language level")).toHaveAttribute("aria-sort", "ascending");
    await sortButton(page, "Language level").click();

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune", "16 Blocks", "Heidi"]);
  });

  test("lists the newest films first", async ({ page }) => {
    await createScoredFilms();

    await page.goto("/");
    await sortButton(page, "Year").click();

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune", "Heidi", "16 Blocks"]);
  });

  test("lists the oldest films first", async ({ page }) => {
    await createScoredFilms();

    await page.goto("/");
    await sortButton(page, "Year").click();
    await expect(columnHeader(page, "Year")).toHaveAttribute("aria-sort", "descending");
    await sortButton(page, "Year").click();

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Heidi", "Dune"]);
  });

  test("goes back to the most recently captured first on the third click", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    await page.goto("/");
    await sortButton(page, "Year").click();
    await expect(columnHeader(page, "Year")).toHaveAttribute("aria-sort", "descending");
    await sortButton(page, "Year").click();
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Heidi", "Dune"]);
    await sortButton(page, "Year").click();

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Heidi", "Dune", "16 Blocks"]);
    await expect(columnHeader(page, "Year")).not.toHaveAttribute("aria-sort");
  });

  test("shows the direction on the sorted column only", async ({ page }) => {
    await createScoredFilms();

    await page.goto("/");
    await sortButton(page, "Language level").click();

    await expect(columnHeader(page, "Language level")).toHaveAttribute("aria-sort", "ascending");
    await expect(columnHeader(page, "Year")).not.toHaveAttribute("aria-sort");
    await expect(sortButton(page, "Year")).toBeVisible();
  });

  test("starts a newly clicked column at its first order", async ({ page }) => {
    await createScoredFilms();

    await page.goto("/");
    await sortButton(page, "Language level").click();
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Dune", "Heidi"]);
    await sortButton(page, "Year").click();

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune", "Heidi", "16 Blocks"]);
    await expect(columnHeader(page, "Year")).toHaveAttribute("aria-sort", "descending");
    await expect(columnHeader(page, "Language level")).not.toHaveAttribute("aria-sort");
  });

  test("keeps the sort after a reload", async ({ page }) => {
    await createScoredFilms();

    await page.goto("/");
    await sortButton(page, "Language level").click();
    await expect(columnHeader(page, "Language level")).toHaveAttribute("aria-sort", "ascending");
    await sortButton(page, "Language level").click();
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune", "16 Blocks", "Heidi"]);

    await page.reload();

    await expect(columnHeader(page, "Language level")).toHaveAttribute("aria-sort", "descending");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune", "16 Blocks", "Heidi"]);
  });
});

test.describe("language level filter", () => {
  // Dune is B1, 16 Blocks A2 and Heidi unscored.
  async function createLeveledFilms(): Promise<void> {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], vocabulary95: 3179, vocabulary98: 11202 });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], vocabulary95: 2100, vocabulary98: 7400 });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
  }

  test("offers every level", async ({ page }) => {
    await page.goto("/");

    await expect(levelSelect(page).getByRole("option")).toHaveText([
      "All levels",
      "A1",
      "A2",
      "B1",
      "B2",
      "C1",
      "C2",
    ]);
  });

  test("lists only the films of the chosen level, without unscored ones", async ({ page }) => {
    await createLeveledFilms();

    await page.goto("/");
    await levelSelect(page).selectOption("B1");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);
  });

  test("lists a film whose score is on its level's upper edge", async ({ page }) => {
    // A2 goes up to 2,610 inclusive; 2,611 is B1.
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"], vocabulary95: 2610, vocabulary98: 8000 });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], vocabulary95: 2611, vocabulary98: 8000 });

    await page.goto("/");
    await levelSelect(page).selectOption("A2");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Heidi"]);
  });

  test("lists every film again for all levels, unscored ones included", async ({ page }) => {
    await createLeveledFilms();

    await page.goto("/");
    await levelSelect(page).selectOption("B1");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);
    await levelSelect(page).selectOption("All levels");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Heidi", "16 Blocks", "Dune"]);
  });

  test("clearing the filters empties them and keeps the sort", async ({ page }) => {
    await createLeveledFilms();

    await page.goto("/");
    await sortButton(page, "Year").click();
    await expect(columnHeader(page, "Year")).toHaveAttribute("aria-sort", "descending");
    await sortButton(page, "Year").click();
    await expect(columnHeader(page, "Year")).toHaveAttribute("aria-sort", "ascending");
    await levelSelect(page).selectOption("C2");
    await searchBox(page).fill("zzz");
    // The search applies once typing pauses; C2 alone already matches no film.
    await expect(page).toHaveURL(/q=zzz/);
    await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();

    await expect(searchBox(page)).toHaveValue("");
    await expect(genreSelect(page)).toHaveValue("");
    await expect(levelSelect(page)).toHaveValue("");
    await expect(fromYear(page)).toHaveValue("");
    await expect(toYear(page)).toHaveValue("");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Heidi", "Dune"]);
    await expect(columnHeader(page, "Year")).toHaveAttribute("aria-sort", "ascending");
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

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Heidi", "16 Blocks"]);
  });

  test("lists the films from a year on when only that is set", async ({ page }) => {
    await createFilmsOfYears();

    await page.goto("/");
    await fromYear(page).fill("2015");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune", "Heidi"]);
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
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune", "Heidi", "16 Blocks"]);
  });

  test("combines with the level and the genre", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Action"], vocabulary95: 3179, vocabulary98: 11202 });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], vocabulary95: 3000, vocabulary98: 10000 });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"], vocabulary95: 2900, vocabulary98: 9000 });

    await page.goto("/");
    await genreSelect(page).selectOption("Action");
    await levelSelect(page).selectOption("B1");
    await fromYear(page).fill("2010");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);
  });

  test("keeps the sort, the level and the years after a reload", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], vocabulary95: 3179, vocabulary98: 11202 });
    await createFilm({ title: "Heidi", year: 2008, genres: ["Familie"], vocabulary95: 3400, vocabulary98: 11000 });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], vocabulary95: 2900, vocabulary98: 9000 });
    await createFilm({ title: "Bibi", year: 2004, genres: ["Familie"], vocabulary95: 3000, vocabulary98: 9500 });

    await page.goto("/");
    await sortButton(page, "Language level").click();
    await expect(columnHeader(page, "Language level")).toHaveAttribute("aria-sort", "ascending");
    await levelSelect(page).selectOption("B1");
    await fromYear(page).fill("2000");
    await toYear(page).fill("2010");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Bibi", "Heidi"]);

    await page.reload();

    await expect(columnHeader(page, "Language level")).toHaveAttribute("aria-sort", "ascending");
    await expect(levelSelect(page)).toHaveValue("B1");
    await expect(fromYear(page)).toHaveValue("2000");
    await expect(toYear(page)).toHaveValue("2010");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["16 Blocks", "Bibi", "Heidi"]);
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

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);
  });

  test("combines with the search text", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");
    await genreSelect(page).selectOption("Action");
    await searchBox(page).fill("dune");

    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);
  });

  test("keeps the genre and the search after a reload", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "Dune - Der Wüstenplanet", year: 1984, genres: ["Science Fiction"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");
    await genreSelect(page).selectOption("Action");
    await searchBox(page).fill("dune");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);

    await page.reload();

    await expect(genreSelect(page)).toHaveValue("Action");
    await expect(searchBox(page)).toHaveValue("dune");
    await expect.poll(() => listedTitles(filmTable(page))).toEqual(["Dune"]);
  });
});

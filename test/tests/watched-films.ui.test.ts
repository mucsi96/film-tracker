import type { Locator, Page } from "@playwright/test";
import {
  chosenStatus,
  expectNoSidewaysScrolling,
  filmCard,
  filmDetails,
  listedTitles,
  openFilmDetails,
  statusSelect,
} from "../app.ts";
import { createFilm, getFilmStatus } from "../db.ts";
import { expect, test } from "../fixtures.ts";
import { whilePaused } from "../pod.ts";

const chooseStatus = (details: Locator, label: string) => statusSelect(details).selectOption({ label });
const watchedDate = (details: Locator) => details.getByRole("status");

const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search" });
const statusFilter = (page: Page) => page.getByRole("search").getByRole("combobox", { name: "Status" });
const chosenFilter = (page: Page) => statusFilter(page).getByRole("option", { selected: true });
const chooseFilter = (page: Page, label: string) => statusFilter(page).selectOption({ label });
const onlyWatchedMatch = (page: Page) => page.getByRole("heading", { name: "Only watched films match" });

/** The API gives up on the paused database after 5 seconds. */
const untilGivenUp = { timeout: 15_000 };

test("Marking a film", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");
  await expect(chosenStatus(details)).toHaveText("Not watched");
  await expect(statusSelect(details).getByRole("option")).toHaveText(["Not watched", "Watching", "Watched"]);
  await expect(watchedDate(details)).toBeEmpty();
  await statusSelect(details).focus();
  await chooseStatus(details, "Watched");

  await expect(watchedDate(details)).toHaveText(/^Watched on \d/);
  await expect(chosenStatus(details)).toHaveText("Watched");
  // Saving does not take the keyboard focus away.
  await expect(statusSelect(details)).toBeFocused();

  await page.reload();

  await expect(watchedDate(filmDetails(page, "Dune"))).toHaveText(/^Watched on \d/);
  await expect(chosenStatus(filmDetails(page, "Dune"))).toHaveText("Watched");
});

test("Starting a film", async ({ page }) => {
  const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");
  await statusSelect(details).focus();
  await chooseStatus(details, "Watching");

  // The select shows the choice at once, so wait until it is stored before reloading.
  await expect.poll(() => getFilmStatus(id)).toEqual({ watching: true, watched: false });
  await expect(chosenStatus(details)).toHaveText("Watching");
  await expect(watchedDate(details)).toBeEmpty();
  await expect(statusSelect(details)).toBeFocused();

  await page.reload();

  await expect(chosenStatus(filmDetails(page, "Dune"))).toHaveText("Watching");
  await expect(watchedDate(filmDetails(page, "Dune"))).toBeEmpty();
});

test("Finishing a film", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watching: true });

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");
  await expect(chosenStatus(details)).toHaveText("Watching");
  await chooseStatus(details, "Watched");

  const today = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/Berlin" }).format(new Date());
  await expect(watchedDate(details)).toHaveText(`Watched on ${today}`);
  await expect(chosenStatus(details)).toHaveText("Watched");
});

test("Watching a film again", async ({ page }) => {
  const { id } = await createFilm({
    title: "Dune",
    year: 2021,
    genres: ["Science Fiction"],
    watchedAt: "2026-12-31T23:30:00Z",
  });

  await page.goto("/?watched=all");
  const details = await openFilmDetails(page, "Dune");
  await chooseStatus(details, "Watching");

  await expect(watchedDate(details)).toBeEmpty();
  await expect(chosenStatus(details)).toHaveText("Watching");
  expect(await getFilmStatus(id)).toEqual({ watching: true, watched: false });
});

test("Date of a watched film", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2026-12-31T23:30:00Z" });

  await page.goto("/?watched=all");
  const details = await openFilmDetails(page, "Dune");

  await expect(watchedDate(details)).toHaveText("Watched on 1 Jan 2027");
});

test("Undoing the mark", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2026-12-31T23:30:00Z" });

  await page.goto("/?watched=all");
  const details = await openFilmDetails(page, "Dune");
  await chooseStatus(details, "Not watched");

  await expect(watchedDate(details)).toBeEmpty();
  await expect(chosenStatus(details)).toHaveText("Not watched");
});

test("Giving up a film", async ({ page }) => {
  const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watching: true });

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");
  await chooseStatus(details, "Not watched");

  await expect.poll(() => getFilmStatus(id)).toEqual({ watching: false, watched: false });
  await expect(chosenStatus(details)).toHaveText("Not watched");
});

test("changes chosen while an earlier one is saved end with the last one", async ({ page }) => {
  const { id } = await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");
  // The paused database holds the first request back until both are chosen.
  await whilePaused("db", async () => {
    await chooseStatus(details, "Watching");
    await chooseStatus(details, "Not watched");
    await expect(chosenStatus(details)).toHaveText("Not watched");
  });

  await expect.poll(() => getFilmStatus(id)).toEqual({ watching: false, watched: false });
  await expect(chosenStatus(details)).toHaveText("Not watched");
});

test("Marking fails", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");

  await whilePaused("db", async () => {
    await statusSelect(details).focus();
    await chooseStatus(details, "Watched");

    await expect(details.getByRole("alert")).toHaveText("Your change was not saved. Try again.", untilGivenUp);
    await expect(chosenStatus(details)).toHaveText("Not watched");
    await expect(statusSelect(details)).toBeFocused();
    await expect(watchedDate(details)).toBeEmpty();
  });
});

test("Watched and unwatched cards", { tag: "@phone" }, async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2026-12-31T23:30:00Z" });
  await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

  await page.goto("/");
  await chooseFilter(page, "All films");

  await expect(filmCard(page, "Dune").getByText("Watched", { exact: true })).toBeVisible();
  await expect(filmCard(page, "Heidi")).toBeVisible();
  await expect(filmCard(page, "Heidi").getByText("Watched")).toHaveCount(0);
  await expectNoSidewaysScrolling(page);
});

test("Badge on the card", { tag: "@phone" }, async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watching: true });
  await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

  await page.goto("/");

  await expect(filmCard(page, "Dune").getByText("Watching", { exact: true })).toBeVisible();
  await expect(filmCard(page, "Heidi")).toBeVisible();
  await expect(filmCard(page, "Heidi").getByText("Watching")).toHaveCount(0);
  await expectNoSidewaysScrolling(page);
});

test.describe("Films being watched come first", () => {
  test("Film being watched is on top", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watching: true });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    await page.goto("/");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune", "Heidi"]);
  });

  test("The sort applies within each part", async ({ page }) => {
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"], watching: true });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], watching: true });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Nachtzug", year: 2019, genres: ["Thriller"] });

    await page.goto("/");
    await page.getByRole("combobox", { name: "Sort" }).selectOption({ label: "Newest" });

    await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "16 Blocks", "Dune", "Nachtzug"]);
  });

  test("Among all films", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watching: true });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"], watchedAt: "2026-12-31T23:30:00Z" });

    await page.goto("/");
    await chooseFilter(page, "All films");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune", "Heidi"]);
  });
});

test.describe("status filter", { tag: "@phone" }, () => {
  /** "Dune" is watched, "Heidi" is not watched and "Nachtzug" is being watched. */
  async function createFilmOfEachStatus(): Promise<{ duneId: string }> {
    const dune = await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      watchedAt: "2026-12-31T23:30:00Z",
    });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
    await createFilm({ title: "Nachtzug", year: 2019, genres: ["Thriller"], watching: true });
    return { duneId: dune.id };
  }

  test("Watched films are hidden by default", async ({ page }) => {
    await createFilmOfEachStatus();

    await page.goto("/");

    await expect.poll(() => listedTitles(page)).toEqual(["Nachtzug", "Heidi"]);
    await expect(chosenFilter(page)).toHaveText("Watching and not watched");
    await expect(statusFilter(page).getByRole("option")).toHaveText([
      "Watching and not watched",
      "Watching",
      "Not watched",
      "Watched",
      "All films",
    ]);
    await expectNoSidewaysScrolling(page);
  });

  test("Only films being watched", async ({ page }) => {
    await createFilmOfEachStatus();

    await page.goto("/");
    await chooseFilter(page, "Watching");

    await expect.poll(() => listedTitles(page)).toEqual(["Nachtzug"]);
  });

  test("Only films not watched", async ({ page }) => {
    await createFilmOfEachStatus();

    await page.goto("/");
    await chooseFilter(page, "Not watched");

    await expect.poll(() => listedTitles(page)).toEqual(["Heidi"]);
  });

  test("Only watched films", async ({ page }) => {
    await createFilmOfEachStatus();

    await page.goto("/");
    await chooseFilter(page, "Watched");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });

  test("All films", async ({ page }) => {
    await createFilmOfEachStatus();

    await page.goto("/");
    await chooseFilter(page, "All films");

    await expect.poll(() => listedTitles(page)).toEqual(["Nachtzug", "Heidi", "Dune"]);
  });

  test("Film leaves the list when marked", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    await page.goto("/");
    const details = await openFilmDetails(page, "Dune");
    await chooseStatus(details, "Watched");
    await expect(watchedDate(details)).toHaveText(/^Watched on \d/);
    await details.getByRole("button", { name: "Close" }).click();

    await expect(details).toBeHidden();
    await expect.poll(() => listedTitles(page)).toEqual(["Heidi"]);
  });

  test("Searching for a watched film", async ({ page }) => {
    await createFilmOfEachStatus();

    await page.goto("/");
    await searchBox(page).fill("dune");

    await expect(onlyWatchedMatch(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "No films match" })).toHaveCount(0);

    await page.getByRole("button", { name: "Show watched films" }).click();

    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
    await expect(chosenFilter(page)).toHaveText("Watched");
    await expect(searchBox(page)).toHaveValue("dune");
  });

  test("Every film is watched", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2026-12-31T23:30:00Z" });

    await page.goto("/");

    await expect(onlyWatchedMatch(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "No films yet" })).toHaveCount(0);
  });

  test("Reload keeps the watched filter", async ({ page }) => {
    await createFilmOfEachStatus();

    await page.goto("/");
    await chooseFilter(page, "All films");
    await expect.poll(() => listedTitles(page)).toEqual(["Nachtzug", "Heidi", "Dune"]);

    await page.reload();

    await expect(chosenFilter(page)).toHaveText("All films");
    await expect.poll(() => listedTitles(page)).toEqual(["Nachtzug", "Heidi", "Dune"]);
  });

  test("Link saved before the status filter", async ({ page }) => {
    await createFilmOfEachStatus();

    await page.goto("/?watched=yes");

    await expect(chosenFilter(page)).toHaveText("Watched");
    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });

  test("No film is being watched", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2026-12-31T23:30:00Z" });

    await page.goto("/");
    await chooseFilter(page, "Watching");

    await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();
    await expect(onlyWatchedMatch(page)).toHaveCount(0);
  });

  test("Clearing the filters resets the watched filter", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    await page.goto("/");
    await chooseFilter(page, "Watched");
    await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();

    await expect(chosenFilter(page)).toHaveText("Watching and not watched");
    await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "Dune"]);
  });

  test("Film hidden by the watched filter", async ({ page }) => {
    const { duneId } = await createFilmOfEachStatus();

    await page.goto(`/?film=${duneId}`);

    const details = filmDetails(page, "Dune");
    await expect(watchedDate(details)).toHaveText("Watched on 1 Jan 2027");

    await details.getByRole("button", { name: "Close" }).click();

    await expect(details).toBeHidden();
    await expect.poll(() => listedTitles(page)).toEqual(["Nachtzug", "Heidi"]);
  });
});

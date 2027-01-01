import type { Locator, Page } from "@playwright/test";
import { expectNoSidewaysScrolling, filmCard, filmDetails, listedTitles, openFilmDetails } from "../app.ts";
import { createFilm } from "../db.ts";
import { expect, test } from "../fixtures.ts";
import { whilePaused } from "../pod.ts";

const markAsWatched = (details: Locator) => details.getByRole("button", { name: "Mark as watched" });
const markAsNotWatched = (details: Locator) => details.getByRole("button", { name: "Mark as not watched" });
const watchedDate = (details: Locator) => details.getByRole("status");

const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search" });
const watchedSelect = (page: Page) => page.getByRole("combobox", { name: "Watched" });
const chosenWatched = (page: Page) => watchedSelect(page).getByRole("option", { selected: true });
const chooseWatched = (page: Page, label: string) => watchedSelect(page).selectOption({ label });
const onlyWatchedMatch = (page: Page) => page.getByRole("heading", { name: "Only watched films match" });

/** The API gives up on the paused database after 5 seconds. */
const untilGivenUp = { timeout: 15_000 };

test("Marking a film", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");
  await expect(watchedDate(details)).toBeEmpty();
  await markAsWatched(details).click();

  await expect(watchedDate(details)).toHaveText(/^Watched on \d/);
  await expect(markAsWatched(details)).toHaveCount(0);
  // The same button now undoes the mark, so the keyboard stays where it was.
  await expect(markAsNotWatched(details)).toBeFocused();

  await page.reload();

  await expect(watchedDate(filmDetails(page, "Dune"))).toHaveText(/^Watched on \d/);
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
  await markAsNotWatched(details).click();

  await expect(markAsWatched(details)).toBeVisible();
  await expect(watchedDate(details)).toBeEmpty();
});

test("Marking fails", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");

  await whilePaused("db", async () => {
    await markAsWatched(details).click();

    await expect(details.getByRole("alert")).toHaveText("Your change was not saved. Try again.", untilGivenUp);
    await expect(markAsWatched(details)).toBeEnabled();
    await expect(watchedDate(details)).toBeEmpty();
  });
});

test("Watched and unwatched cards", { tag: "@phone" }, async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2026-12-31T23:30:00Z" });
  await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

  await page.goto("/");
  await chooseWatched(page, "All films");

  await expect(filmCard(page, "Dune").getByText("Watched", { exact: true })).toBeVisible();
  await expect(filmCard(page, "Heidi")).toBeVisible();
  await expect(filmCard(page, "Heidi").getByText("Watched")).toHaveCount(0);
  await expectNoSidewaysScrolling(page);
});

test.describe("watched filter", { tag: "@phone" }, () => {
  /** "Dune" is watched and "Heidi" is not. */
  async function createWatchedAndUnwatched(): Promise<{ duneId: string }> {
    const dune = await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      watchedAt: "2026-12-31T23:30:00Z",
    });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });
    return { duneId: dune.id };
  }

  test("Watched films are hidden by default", async ({ page }) => {
    await createWatchedAndUnwatched();

    await page.goto("/");

    await expect.poll(() => listedTitles(page)).toEqual(["Heidi"]);
    await expect(chosenWatched(page)).toHaveText("Not watched");
    await expect(watchedSelect(page).getByRole("option")).toHaveText(["Not watched", "Watched", "All films"]);
    await expectNoSidewaysScrolling(page);
  });

  test("Only watched films", async ({ page }) => {
    await createWatchedAndUnwatched();

    await page.goto("/");
    await chooseWatched(page, "Watched");

    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
  });

  test("All films", async ({ page }) => {
    await createWatchedAndUnwatched();

    await page.goto("/");
    await chooseWatched(page, "All films");

    await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "Dune"]);
  });

  test("Film leaves the list when marked", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    await page.goto("/");
    const details = await openFilmDetails(page, "Dune");
    await markAsWatched(details).click();
    await expect(watchedDate(details)).toHaveText(/^Watched on \d/);
    await details.getByRole("button", { name: "Close" }).click();

    await expect(details).toBeHidden();
    await expect.poll(() => listedTitles(page)).toEqual(["Heidi"]);
  });

  test("Searching for a watched film", async ({ page }) => {
    await createWatchedAndUnwatched();

    await page.goto("/");
    await searchBox(page).fill("dune");

    await expect(onlyWatchedMatch(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "No films match" })).toHaveCount(0);

    await page.getByRole("button", { name: "Show watched films" }).click();

    await expect.poll(() => listedTitles(page)).toEqual(["Dune"]);
    await expect(chosenWatched(page)).toHaveText("Watched");
    await expect(searchBox(page)).toHaveValue("dune");
  });

  test("Every film is watched", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2026-12-31T23:30:00Z" });

    await page.goto("/");

    await expect(onlyWatchedMatch(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "No films yet" })).toHaveCount(0);
  });

  test("Reload keeps the watched filter", async ({ page }) => {
    await createWatchedAndUnwatched();

    await page.goto("/");
    await chooseWatched(page, "All films");
    await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "Dune"]);

    await page.reload();

    await expect(chosenWatched(page)).toHaveText("All films");
    await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "Dune"]);
  });

  test("Clearing the filters resets the watched filter", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"] });

    await page.goto("/");
    await chooseWatched(page, "Watched");
    await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();

    await expect(chosenWatched(page)).toHaveText("Not watched");
    await expect.poll(() => listedTitles(page)).toEqual(["Heidi", "Dune"]);
  });

  test("Film hidden by the watched filter", async ({ page }) => {
    const { duneId } = await createWatchedAndUnwatched();

    await page.goto(`/?film=${duneId}`);

    const details = filmDetails(page, "Dune");
    await expect(watchedDate(details)).toHaveText("Watched on 1 Jan 2027");

    await details.getByRole("button", { name: "Close" }).click();

    await expect(details).toBeHidden();
    await expect.poll(() => listedTitles(page)).toEqual(["Heidi"]);
  });
});

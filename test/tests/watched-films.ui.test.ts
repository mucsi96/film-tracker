import type { Locator } from "@playwright/test";
import { expectNoSidewaysScrolling, filmCard, filmDetails, openFilmDetails } from "../app.ts";
import { createFilm } from "../db.ts";
import { expect, test } from "../fixtures.ts";
import { whilePaused } from "../pod.ts";

const markAsWatched = (details: Locator) => details.getByRole("button", { name: "Mark as watched" });
const markAsNotWatched = (details: Locator) => details.getByRole("button", { name: "Mark as not watched" });
const watchedDate = (details: Locator) => details.getByRole("status");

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

  await page.goto("/");
  const details = await openFilmDetails(page, "Dune");

  await expect(watchedDate(details)).toHaveText("Watched on 1 Jan 2027");
});

test("Undoing the mark", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], watchedAt: "2026-12-31T23:30:00Z" });

  await page.goto("/");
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

  await expect(filmCard(page, "Dune").getByText("Watched", { exact: true })).toBeVisible();
  await expect(filmCard(page, "Heidi")).toBeVisible();
  await expect(filmCard(page, "Heidi").getByText("Watched")).toHaveCount(0);
  await expectNoSidewaysScrolling(page);
});

import type { Page } from "@playwright/test";
import { expectNoSidewaysScrolling, tableData } from "../app.ts";
import { createFilm, setLearnLanguageSettings } from "../db.ts";
import { expect, test } from "../fixtures.ts";
import { lastKnownLemmasQuery, makeLearnLanguageFail, setKnownLemmas } from "../learn-language.ts";

const wordsTable = (page: Page) => page.getByRole("table", { name: "Words to learn" });
const pageHeading = (page: Page) => page.getByRole("heading", { name: "Words to learn", level: 1 });

// The page retries a failing request before it gives up.
const untilGivenUp = { timeout: 15_000 };

test.describe("with a source group chosen", () => {
  test.beforeEach(() => setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" }));

  test("Opening the page", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { befehl: 1000, schwert: 5 } });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"], lemmas: { befehl: 234 } });
    const words = [
      { Position: "1", Word: "befehl", Occurrences: "1,234" },
      { Position: "2", Word: "schwert", Occurrences: "5" },
    ];

    await page.goto("/");
    await page.getByRole("link", { name: "Words to learn" }).click();

    await expect(page).toHaveURL("/words-to-learn");
    await expect(pageHeading(page)).toBeVisible();
    await expect.poll(() => tableData(wordsTable(page))).toEqual(words);

    await page.reload();
    await expect.poll(() => tableData(wordsTable(page))).toEqual(words);
  });

  test("A word was learned", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { befehl: 7, schwert: 5 } });
    await page.goto("/words-to-learn");
    await expect(wordsTable(page).getByRole("cell", { name: "befehl", exact: true })).toBeVisible();

    await setKnownLemmas(["befehl"]);
    await page.reload();

    await expect
      .poll(() => tableData(wordsTable(page)))
      .toEqual([{ Position: "1", Word: "schwert", Occurrences: "5" }]);
  });

  test("Articles are not among the words to learn", async ({ page }) => {
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      lemmas: { der: 300, ein: 120, kein: 9, dieser: 7, mein: 5 },
    });

    await page.goto("/words-to-learn");

    await expect
      .poll(() => tableData(wordsTable(page)))
      .toEqual([
        { Position: "1", Word: "kein", Occurrences: "9" },
        { Position: "2", Word: "dieser", Occurrences: "7" },
        { Position: "3", Word: "mein", Occurrences: "5" },
      ]);
  });

  test("Learn Language does not answer", async ({ page }) => {
    await makeLearnLanguageFail();
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { befehl: 7 } });

    await page.goto("/words-to-learn");

    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Could not load the words", untilGivenUp);
    await expect(alert).toContainText("Learn Language may not be reachable");
    await expect(wordsTable(page)).toHaveCount(0);
  });

  test("Nothing to recommend: every word is known", async ({ page }) => {
    await setKnownLemmas(["befehl"]);
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { befehl: 7 } });

    await page.goto("/words-to-learn");

    await expect(page.getByRole("heading", { name: "No words to recommend" })).toBeVisible();
    await expect(wordsTable(page)).toHaveCount(0);
  });

  test("Nothing to recommend: no film captured", async ({ page }) => {
    await page.goto("/words-to-learn");

    await expect(page.getByRole("heading", { name: "No words to recommend" })).toBeVisible();
  });

  test.describe("on a phone", { tag: "@phone" }, () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("Phone", async ({ page }) => {
      const longWord = "rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz";
      const words = Array.from({ length: 49 }, (_, i) => `wort${String(i).padStart(2, "0")}`);
      await createFilm({
        title: "Dune",
        year: 2021,
        genres: ["Science Fiction"],
        lemmas: { [longWord]: 1234, ...Object.fromEntries(words.map((lemma) => [lemma, 2])) },
      });

      await page.goto("/words-to-learn");

      await expect(wordsTable(page).getByRole("cell", { name: longWord })).toBeVisible();
      await expect.poll(async () => (await tableData(wordsTable(page))).length).toBe(50);
      for (const name of ["Position", "Word", "Occurrences"]) {
        await expect(wordsTable(page).getByRole("columnheader", { name })).toBeInViewport({ ratio: 1 });
      }
      await expectNoSidewaysScrolling(page);
    });
  });
});

test("Learn Language not set up", async ({ page }) => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { befehl: 7 } });

  await page.goto("/words-to-learn");
  await page.getByRole("link", { name: "Choose Learn Language source groups in Settings" }).click();

  await expect(page).toHaveURL("/settings/learn-language");
  expect(await lastKnownLemmasQuery()).toBeNull();
});

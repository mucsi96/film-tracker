import { tableData } from "../app.ts";
import { createFilm, createGenre } from "../db.ts";
import { expect, test } from "../fixtures.ts";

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

    expect(await tableData(page.getByRole("table"))).toEqual([
      {
        Poster: "",
        Title: "16 Blocks",
        Year: "2006",
        Genres: "Action",
        Duration: "1 h 42 min",
        Cast: "",
        Description: "",
      },
      {
        Poster: "",
        Title: "Dune",
        Year: "2021",
        Genres: "Science Fiction, Action",
        Duration: "2 h 35 min",
        Cast: "Timothée Chalamet, Rebecca Ferguson",
        Description: "Paul Atreides reist nach Arrakis.",
      },
    ]);
  });

  test("shows a poster placeholder for a film without a poster", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    await page.goto("/");

    await expect(page.getByRole("row", { name: /Dune/ }).getByRole("img", { name: "No poster" })).toBeVisible();
  });

  test("explains that films are added with the browser extension when there are none", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByText("No films yet")).toBeVisible();
    await expect(page.getByText(/browser extension/)).toBeVisible();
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
    await page.getByRole("searchbox", { name: "Search" }).fill("royal");

    await expect(page.getByRole("cell", { name: "Dune" })).toHaveCount(0);
    expect((await tableData(page.getByRole("table"))).map(({ Title }) => Title)).toEqual([
      "The Royal Nanny - Ein königlicher Geheimauftrag",
    ]);
  });

  test("finds a film by an actor's name", async ({ page }) => {
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], cast: ["Bruce Willis"] });
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], cast: ["Zendaya"] });

    await page.goto("/");
    await page.getByRole("searchbox", { name: "Search" }).fill("willis");

    await expect(page.getByRole("cell", { name: "Dune" })).toHaveCount(0);
    expect((await tableData(page.getByRole("table"))).map(({ Title }) => Title)).toEqual(["16 Blocks"]);
  });

  test("shows that no films match and clears the search", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    await page.goto("/");
    await page.getByRole("searchbox", { name: "Search" }).fill("titanic");

    await expect(page.getByText("No films match")).toBeVisible();

    await page.getByRole("button", { name: "Clear search" }).click();

    await expect(page.getByRole("searchbox", { name: "Search" })).toHaveValue("");
    await expect(page.getByRole("cell", { name: "Dune" })).toBeVisible();
  });
});

test.describe("genre filter", () => {
  test("offers the genres of captured films, sorted", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "The Royal Nanny", year: 2022, genres: ["Romantik"] });

    await page.goto("/");

    await expect(page.getByRole("combobox", { name: "Genre" }).getByRole("option")).toHaveText([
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

    await expect(page.getByRole("combobox", { name: "Genre" }).getByRole("option")).toHaveText([
      "All genres",
      "Science Fiction",
    ]);
  });

  test("combines with the search text", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");
    await page.getByRole("combobox", { name: "Genre" }).selectOption("Action");
    await page.getByRole("searchbox", { name: "Search" }).fill("dune");

    await expect(page.getByRole("cell", { name: "16 Blocks" })).toHaveCount(0);
    expect((await tableData(page.getByRole("table"))).map(({ Title }) => Title)).toEqual(["Dune"]);
  });

  test("keeps the genre and the search after a reload", async ({ page }) => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await createFilm({ title: "Dune - Der Wüstenplanet", year: 1984, genres: ["Science Fiction"] });
    await createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    await page.goto("/");
    await page.getByRole("combobox", { name: "Genre" }).selectOption("Action");
    await page.getByRole("searchbox", { name: "Search" }).fill("dune");
    await expect(page.getByRole("cell", { name: "16 Blocks" })).toHaveCount(0);

    await page.reload();

    await expect(page.getByRole("combobox", { name: "Genre" })).toHaveValue("Action");
    await expect(page.getByRole("searchbox", { name: "Search" })).toHaveValue("dune");
    await expect(page.getByRole("cell", { name: "Dune", exact: true })).toBeVisible();
    expect((await tableData(page.getByRole("table"))).map(({ Title }) => Title)).toEqual(["Dune"]);
  });
});

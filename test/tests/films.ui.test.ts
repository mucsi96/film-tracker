import { describe, expect, test } from "vitest";
import { commands, userEvent } from "vitest/browser";
import { openApp, reloadApp, tableData } from "../app.ts";

describe("film list", () => {
  test("lists captured films, most recently captured first", async () => {
    await commands.createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction", "Action"],
      cast: ["Timothée Chalamet", "Rebecca Ferguson"],
      description: "Paul Atreides reist nach Arrakis.",
      durationSeconds: 9300,
    });
    await commands.createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], durationSeconds: 6120 });

    const app = await openApp("/");

    expect(await tableData(app.getByRole("table"))).toEqual([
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

  test("shows a poster placeholder for a film without a poster", async () => {
    await commands.createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    const app = await openApp("/");

    await expect
      .element(app.getByRole("row", { name: /Dune/ }).getByRole("img", { name: "No poster" }))
      .toBeVisible();
  });

  test("explains that films are added with the browser extension when there are none", async () => {
    const app = await openApp("/");

    await expect.element(app.getByText("No films yet")).toBeVisible();
    await expect.element(app.getByText(/browser extension/)).toBeVisible();
  });
});

describe("search", () => {
  test("narrows the list by title", async () => {
    await commands.createFilm({
      title: "The Royal Nanny - Ein königlicher Geheimauftrag",
      year: 2022,
      genres: ["Romantik"],
    });
    await commands.createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    const app = await openApp("/");
    await userEvent.fill(app.getByRole("searchbox", { name: "Search" }), "royal");

    await expect.element(app.getByRole("cell", { name: "Dune" })).not.toBeInTheDocument();
    expect((await tableData(app.getByRole("table"))).map(({ Title }) => Title)).toEqual([
      "The Royal Nanny - Ein königlicher Geheimauftrag",
    ]);
  });

  test("finds a film by an actor's name", async () => {
    await commands.createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"], cast: ["Bruce Willis"] });
    await commands.createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], cast: ["Zendaya"] });

    const app = await openApp("/");
    await userEvent.fill(app.getByRole("searchbox", { name: "Search" }), "willis");

    await expect.element(app.getByRole("cell", { name: "Dune" })).not.toBeInTheDocument();
    expect((await tableData(app.getByRole("table"))).map(({ Title }) => Title)).toEqual(["16 Blocks"]);
  });

  test("shows that no films match and clears the search", async () => {
    await commands.createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });

    const app = await openApp("/");
    await userEvent.fill(app.getByRole("searchbox", { name: "Search" }), "titanic");

    await expect.element(app.getByText("No films match")).toBeVisible();

    await userEvent.click(app.getByRole("button", { name: "Clear search" }));

    await expect.element(app.getByRole("searchbox", { name: "Search" })).toHaveValue("");
    await expect.element(app.getByRole("cell", { name: "Dune" })).toBeVisible();
  });
});

describe("genre filter", () => {
  test("offers the genres of captured films, sorted", async () => {
    await commands.createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await commands.createFilm({ title: "The Royal Nanny", year: 2022, genres: ["Romantik"] });

    const app = await openApp("/");
    const genre = app.getByRole("combobox", { name: "Genre" });

    await expect.element(genre.getByRole("option", { name: "Romantik" })).toBeInTheDocument();
    expect(optionLabels(genre.element() as HTMLSelectElement)).toEqual([
      "All genres",
      "Action",
      "Romantik",
      "Science Fiction",
    ]);
  });

  test("does not offer a genre no film has any more", async () => {
    await commands.createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"] });
    await commands.createGenre("Abenteuer");

    const app = await openApp("/");
    const genre = app.getByRole("combobox", { name: "Genre" });

    await expect.element(genre.getByRole("option", { name: "Science Fiction" })).toBeInTheDocument();
    expect(optionLabels(genre.element() as HTMLSelectElement)).toEqual(["All genres", "Science Fiction"]);
  });

  test("combines with the search text", async () => {
    await commands.createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await commands.createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    const app = await openApp("/");
    await userEvent.selectOptions(app.getByRole("combobox", { name: "Genre" }), "Action");
    await userEvent.fill(app.getByRole("searchbox", { name: "Search" }), "dune");

    await expect.element(app.getByRole("cell", { name: "16 Blocks" })).not.toBeInTheDocument();
    expect((await tableData(app.getByRole("table"))).map(({ Title }) => Title)).toEqual(["Dune"]);
  });

  test("keeps the genre and the search after a reload", async () => {
    await commands.createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction", "Action"] });
    await commands.createFilm({ title: "Dune - Der Wüstenplanet", year: 1984, genres: ["Science Fiction"] });
    await commands.createFilm({ title: "16 Blocks", year: 2006, genres: ["Action"] });

    let app = await openApp("/");
    await userEvent.selectOptions(app.getByRole("combobox", { name: "Genre" }), "Action");
    await userEvent.fill(app.getByRole("searchbox", { name: "Search" }), "dune");
    await expect.element(app.getByRole("cell", { name: "16 Blocks" })).not.toBeInTheDocument();

    app = await reloadApp();

    await expect.element(app.getByRole("combobox", { name: "Genre" })).toHaveValue("Action");
    await expect.element(app.getByRole("searchbox", { name: "Search" })).toHaveValue("dune");
    await expect.element(app.getByRole("cell", { name: "Dune", exact: true })).toBeVisible();
    expect((await tableData(app.getByRole("table"))).map(({ Title }) => Title)).toEqual(["Dune"]);
  });
});

function optionLabels(select: HTMLSelectElement): string[] {
  return [...select.options].map(({ label }) => label);
}

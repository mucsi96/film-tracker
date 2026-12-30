import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { getAccessToken } from "../auth.ts";
import { createExtensionKey, createFilm, setLearnLanguageSettings } from "../db.ts";
import { lastKnownLemmasQuery, makeLearnLanguageFail, setKnownLemmas } from "../learn-language.ts";
import { pod } from "../pod.ts";

let token: string;

beforeAll(async () => {
  token = await getAccessToken();
});

const getRecommendedWords = (authorization = `Bearer ${token}`) =>
  fetch(`${pod.baseUrl}/api/recommended-words`, { headers: { authorization } });

const answer = async (response: Response) => ({ status: response.status, body: await response.json() });

describe("recommended words", () => {
  beforeEach(() => setLearnLanguageSettings({ sourceGroupIds: ["german"], cardType: "VOCABULARY" }));

  test("Occurrences are summed over the films", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { schwert: 5, befehl: 4 } });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"], lemmas: { befehl: 3, abend: 1 } });

    expect(await answer(await getRecommendedWords())).toEqual({
      status: 200,
      body: [
        { lemma: "befehl", occurrences: 7 },
        { lemma: "schwert", occurrences: 5 },
        { lemma: "abend", occurrences: 1 },
      ],
    });
  });

  test("Known words are left out", async () => {
    await setKnownLemmas(["gehen"]);
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { gehen: 20, königreich: 2 } });

    expect(await (await getRecommendedWords()).json()).toEqual([{ lemma: "königreich", occurrences: 2 }]);
  });

  test("Same number of occurrences", async () => {
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { schwert: 4, befehl: 2, abend: 2 } });
    await createFilm({ title: "Heidi", year: 2015, genres: ["Familie"], lemmas: { befehl: 2, abend: 2 } });

    expect(await (await getRecommendedWords()).json()).toEqual([
      { lemma: "abend", occurrences: 4 },
      { lemma: "befehl", occurrences: 4 },
      { lemma: "schwert", occurrences: 4 },
    ]);
  });

  test("More than 50 unknown words", async () => {
    const frequent = Array.from({ length: 50 }, (_, i) => `wort${String(i).padStart(2, "0")}`);
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      lemmas: { abend: 1, ...Object.fromEntries(frequent.map((lemma) => [lemma, 2])) },
    });

    expect(await (await getRecommendedWords()).json()).toEqual(frequent.map((lemma) => ({ lemma, occurrences: 2 })));
  });

  test("Articles do not take a place", async () => {
    const others = Array.from({ length: 50 }, (_, i) => `wort${String(i).padStart(2, "0")}`);
    await createFilm({
      title: "Dune",
      year: 2021,
      genres: ["Science Fiction"],
      lemmas: { der: 300, ein: 120, ...Object.fromEntries(others.map((lemma) => [lemma, 2])) },
    });

    expect(await (await getRecommendedWords()).json()).toEqual(others.map((lemma) => ({ lemma, occurrences: 2 })));
  });

  test("Learn Language cannot be reached", async () => {
    await makeLearnLanguageFail();
    await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3 } });

    expect(await answer(await getRecommendedWords())).toEqual({ status: 503, body: { error: "Service unavailable" } });
  });

  test("Request with an extension key is rejected", async () => {
    await createExtensionKey({ name: "Windows Chrome", key: "valid-key", createdAt: "2026-12-10T09:30:00Z" });

    expect(await answer(await getRecommendedWords("Bearer valid-key"))).toEqual({
      status: 401,
      body: { error: "Unauthorized" },
    });
  });
});

test("No source group chosen", async () => {
  await createFilm({ title: "Dune", year: 2021, genres: ["Science Fiction"], lemmas: { zeit: 3 } });

  expect(await answer(await getRecommendedWords())).toEqual({
    status: 409,
    body: { error: "Choose Learn Language source groups in Settings" },
  });
  expect(await lastKnownLemmasQuery()).toBeNull();
});

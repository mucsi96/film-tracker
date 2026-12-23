# Tasks

## 1. Responsive skill and app shell

- [x] 1.1 Install the `responsive-design` skill with `npx skills add wshobson/agents --skill responsive-design -p -y`. Add its row to the AGENTS.md skills table (UI / design), and mention it next to shadcn/ui in the `context` of `openspec/config.yaml`. Verify that `skills-lock.json` pins it, that `npx skills install` restores it on a clean checkout, and that `openspec validate --all` still passes.
- [x] 1.2 Drop the header's "Films" navigation and make "Film Tracker" an app link to `/`, with a header that fits 375 px (design: Header). Add the `phone` Playwright project (`grep: /@phone/`) and a small helper that asserts no sideways scrolling. Cover "App name leads to the film list" in a UI test tagged `@phone` (the name leads back from Settings, there's no "Films" link, and the page doesn't scroll sideways at 375 px). Update the settings UI test that checked the header navigation. Verify that both Playwright projects pass.

## 2. Drop the language level

- [x] 2.1 Client: remove the Language level column, the level filter, the Easiest/Hardest sorts and the `level` URL parameter. Addresses with `sort=easiest|hardest` or `level=…` show the default list. Remove `cefrLevels` and the score fields from the client `Film` type. Update `films.ui.test.ts` (remove the level and difficulty tests, and add "Address from before the language level was removed"). Verify that the UI tests pass against the unchanged API.
- [x] 2.2 Server: replace scoring with the word filter. `language_level.rs` becomes `frequency_list.rs`, keeping `load` and `counted_lemmas`, whose lookups no longer select ranks (design: Word filter replaces scoring). Captures store the same lemmas and no longer write scores. The list response drops `cefrLevel`, `vocabulary95` and `vocabulary98`. The list API no longer reads `level` and rejects `easiest`/`hardest`. `test/db.ts` fixtures lose the score fields. Verify that the `film-words` counting scenarios pass in `film-capture.api.test.ts`, that "Removed difficulty sort" passes in `films.api.test.ts`, and that `cargo test` and both test suites pass.
- [x] 2.3 Add a forward-only migration dropping `films.vocabulary_95`, `films.vocabulary_98`, `films_vocabulary_check`, `word_frequencies.rank` and `word_forms.rank`, and regenerate `schema.rs`. Make the frequency-list loader stop parsing and storing ranks (design: Ranks are dropped from the frequency list). Verify that:
  - the migration runs on the test pod's database
  - a film captured earlier keeps its lemmas
  - a first start on an empty database still stores 66,820 lemmas and 135,690 word forms
  - `cargo test` and both test suites pass

  It must ship in a release after 2.2 (design: Migration Plan).

## 3. Film cards and sorting

- [x] 3.1 Add the "Sort" select to the toolbar, with "Recently captured", "Newest" and "Oldest". Delete the clickable column headers (`SortableHead`, `nextSort`, `sortDirection`), while the table itself stays for now. Make the toolbar wrap to full-width controls at 375 px. Rewrite the sort UI tests for "Sort by year", "Sort is chosen in one control" ("Default sort") and "Reload keeps the sort and years". Verify that the UI tests pass.
- [x] 3.2 Replace the table with the card grid (design: Cards; Opening details). Each card shows the poster across its width, title, year · duration, genres and the known-words share. Cast, description and "Download words" stay on the card until group 4 moves them, and the poster and title still link to RTL+. Rewrite the list assertions in `films.ui.test.ts` to use `article` locators. Add `@phone` tests for "Film list fits the screen" (Phone, Desktop) and for the poster scenarios. Verify that both Playwright projects pass, and capture production-like screenshots at 1400 × 900 and 375 px.
- [x] 3.3 Sort by known share. The API accepts `mostKnown`/`leastKnown` and orders by the exact share with `NULLS LAST`, then most recently captured. The select offers "Most known" and "Least known", disabled while no source group is chosen. Verify that the "Sort by known share" scenarios pass as API tests (exact comparison, Learn Language unreachable) and as UI tests (order, disabled options).

## 4. Film details

- [x] 4.1 Add the shadcn `sheet` and the film details panel: full screen below 768 px and a side panel from 768 px up (design: One responsive Sheet). The title link and poster on a card open it, and `film=<id>` is pushed to the URL. The panel shows the poster, title, year, duration, genres, cast with lookup notes, description, the known-words share and "Open on RTL+". The card's title and poster stop linking to RTL+, and the card drops its cast and description. Rewrite the RTL+ and cast-note UI tests against the panel. Add UI tests for "Film details open from the list", "Open film is kept in the URL" (Back, reload, film that is not listed) and "Film details open the film's RTL+ detail page", plus a `@phone` test for "Details on a phone". Verify that both Playwright projects pass, and capture screenshots of the list and the open panel at both widths.

## 5. Unknown words

- [x] 5.1 Server: replace `GET /api/films/{id}/words.csv` with `/api/films/{id}/unknown-words.csv` (design: Unknown words endpoint): 409 without a source group, 503 when Learn Language fails, and the `<title> - unknown words.csv` file name. Client: the details offer "Download unknown words", or the Settings link while Learn Language is not set up, and nothing for a film without lemmas or a share. The card drops "Download words". Verify that the "Unknown words download as CSV", "Unknown words need known words" and "Word list requires the owner's sign-in" scenarios pass as API tests, and that the "Film details offer the unknown words for download" scenarios pass as UI tests.

## 6. Settings on narrow screens

- [x] 6.1 Fit the settings navigation and the Learn Language section to 375 px: the navigation row sits above the section and scrolls on its own if needed. Verify with a `@phone` UI test for "Learn Language on a phone".
- [ ] 6.2 Show each extension key as a list entry (name, created, last used, "Revoke") below 768 px, keeping the table from 768 px up. Verify with a `@phone` UI test for "Extension keys on a phone" (revoking still works there), and capture screenshots of the section at both widths.

## Workflow follow-up

- Archive the change after every step's pull request is merged.
- After archiving:
  - delete the emptied `openspec/specs/language-level/` spec
  - update the `film-words` Purpose: the lemmas are kept to show the known-words share and to download the unknown words, not to check the extraction

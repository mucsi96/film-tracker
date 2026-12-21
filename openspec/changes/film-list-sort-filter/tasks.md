# Tasks

## 1. Sort the film list

- [x] 1.1 Sort by language difficulty end to end: `sort` query parameter (`captured`, `easiest`, `hardest`) as a serde enum defaulting to `captured`, mapped to fixed `ORDER BY` clauses with `vocabulary_95 … NULLS LAST` and `captured_at DESC, id` as tie-breakers; `sort` in `FilmFilters` and the URL (omitted for `captured`); a "Sort" select with "Recently captured", "Easiest first" and "Hardest first". Verify with UI tests in `test/tests/films.ui.test.ts` for the "Easiest first" and "Hardest first" scenarios (unscored last) and a reload that keeps the sort, and an API test in `test/tests/films.api.test.ts` that `sort=rating` is a 400; the existing list tests still pass unchanged.
- [x] 1.2 Sort by year: add `newest` and `oldest` (`year DESC`/`ASC`, then `captured_at DESC, id`) and the "Newest first" and "Oldest first" options. Verify with UI tests for the "Newest first", "Oldest first" and "Back to the default order" scenarios.

## 2. Filter by language level

- [ ] 2.1 Level filter end to end: `Cefr::vocabulary_95_range` beside `CEFR_BANDS`, with a `cargo test` that each level's lower edge + 1 and upper edge derive that level; `Cefr` deserializable so `level` parses into it; the range bound into the list query so unscored films drop out; `level` in `FilmFilters` and the URL; a "Language level" select with "All levels" and A1 to C2; the "no films match" state reads "No film matches these filters." and its "Clear filters" button empties search, genre and level but keeps the sort. Verify with UI tests for the "One level", "Level on a band's edge", "All levels" and "Clearing the filters keeps the sort" scenarios (the existing "Clear search" test updated to "Clear filters"), and an API test that `level=D1` is a 400.

## 3. Filter by year range

- [ ] 3.1 Year range end to end: `from` and `to` query parameters (blank means not set, non-numeric is a 400) bound as inclusive `year` bounds; `from` and `to` in `FilmFilters` and the URL, emptied by "Clear filters"; `SearchBox`'s debounce generalized into a `DebouncedInput` used for the search and for "From year" and "To year" number inputs. Verify with UI tests for the "Both bounds", "Only a lower bound", "Range that excludes every film", "Level, years and genre combine" and "Reload keeps the sort, level and years" scenarios, the existing "searches once typing pauses" test still passing, and an API test that `from=twenty` is a 400.

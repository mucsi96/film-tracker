# Proposal

## Why

Every film now has a language level, but the list is always ordered by capture time and can only be
narrowed by text and genre. A learner who wants a film they can follow has to scan the whole list for
it. Sorting by difficulty or by year, and filtering by CEFR level and by year, lets the owner find a
film that fits.

## What Changes

- The Year and Language level column headers sort the list when clicked. The first click gives the
  most useful order (newest first, easiest first by the 95% score), the second reverses it and the third
  goes back to recently captured (the default, as today). The sorted column shows its direction with an
  arrow icon; the other sortable header shows a neutral sort icon. Unscored films always come last when
  sorting by the 95% score.
- The film list gets a language level filter: one CEFR level (A1 to C2) or all levels. While a level is
  set, unscored films are not listed.
- The film list gets a year range filter: an optional "From year" and "To year", both inclusive.
- All filters combine with the search text and the genre. The "no films match" state clears every
  filter at once and keeps the sort.
- The sort, level and years are kept in the page URL with the search text and the genre, so a reload
  or a shared link shows the same list.
- The film list API takes the sort, level and year range as query parameters, and rejects an unknown
  sort or level, or a year that is not a whole number, as a bad request.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `film-catalog`: the list's order becomes the default of a chosen sort; new requirements for sorting
  by the 95% score and by year, filtering by CEFR level and by a year range, clearing all filters, and
  keeping all of them in the URL.

## Impact

- Server: `GET /api/films` (`server/src/films/mod.rs`, `server/src/films/store.rs`) gains the `sort`,
  `level`, `from` and `to` query parameters; `server/src/language_level.rs` exposes the 95% score range
  of each CEFR level so the level filter and the derived level cannot disagree.
- Client: `client/src/films/FilmsPage.tsx`, `filters.ts` and `api.ts` gain sortable Year and Language
  level headers, the level select and the two year inputs, all kept in the URL.
- Tests: `test/tests/films.ui.test.ts` for the new controls, `test/tests/films.api.test.ts` for
  rejected parameters.
- No database migration, no new dependency. The existing API stays compatible: without the new
  parameters it returns the same list in the same order.

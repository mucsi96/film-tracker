# Design

## Context

`GET /api/films` takes `q` and `genre`, binds them into one raw SQL query (`LIST_SQL` in
`server/src/films/store.rs`) and orders by `captured_at DESC, id`. The CEFR level is not stored: it is
derived from `vocabulary_95` in Rust (`language_level::cefr_level` over `CEFR_BANDS`) after the rows are
loaded. The client keeps `q` and `genre` in the URL (`client/src/films/filters.ts`), builds the request
from the same object (`toSearchParams` in `api.ts`) and debounces only the search box. Query
rejections already become a 400 through `crate::extract::Query`.

## Goals / Non-Goals

**Goals:**

- Sort and filter on the server, in the one list query, so the client stays a thin view of the URL.
- Keep the level filter and the shown level in agreement by deriving both from `CEFR_BANDS`.

**Non-Goals:**

- Sorting by the 98% score, by title or by duration; several levels at once; a "up to my level" filter.
- Pagination. The list stays small (one owner's captures).
- Storing the CEFR level in the database.

## Decisions

### Server-side sort and filter, one query

The list request gains `sort`, `level`, `from` and `to`. They join the existing `WHERE` as nullable
binds, like `q` and `genre`, so the SQL stays one fixed statement:

```sql
AND ($3::int IS NULL OR f.vocabulary_95 >  $3)   -- level: lower edge (exclusive)
AND ($4::int IS NULL OR f.vocabulary_95 <= $4)   -- level: upper edge (inclusive), NULL for C2
AND ($5::int IS NULL OR f.year >= $5)
AND ($6::int IS NULL OR f.year <= $6)
```

A chosen level always binds a lower edge (0 for A1), so `vocabulary_95 > $3` also drops unscored films.

*Alternative:* filter and sort in the browser, since the list is small. Rejected: the server already
owns search and genre, the level is derived on the server, and two places applying filters would drift.

### Sort as a closed enum mapped to fixed `ORDER BY` clauses

`sort` deserializes into `enum Sort { Captured, Easiest, Hardest, Newest, Oldest }` (serde,
`rename_all = "lowercase"`, default `Captured`), so an unknown value is rejected by the `Query`
extractor as a 400. Each variant maps to a `&'static str` `ORDER BY` clause appended to the base SQL:

| Sort | `ORDER BY` |
| --- | --- |
| `captured` | `f.captured_at DESC, f.id` |
| `easiest` | `f.vocabulary_95 ASC NULLS LAST, f.captured_at DESC, f.id` |
| `hardest` | `f.vocabulary_95 DESC NULLS LAST, f.captured_at DESC, f.id` |
| `newest` | `f.year DESC, f.captured_at DESC, f.id` |
| `oldest` | `f.year ASC, f.captured_at DESC, f.id` |

Only these constants are concatenated, never request text, so there is no injection surface. Postgres
cannot bind an `ORDER BY` direction, and a `CASE` per sort would hide the plan and the intent.

### The level's score range lives next to the bands

`language_level` gets `Cefr::vocabulary_95_range(self) -> (i32, Option<i32>)`: the exclusive lower
edge (the previous band's upper edge, 0 for A1) and the inclusive upper edge (`None` for C2), read from
`CEFR_BANDS`. `Cefr` gains `Deserialize`, so `level=B1` parses straight into it and `level=D1` is a 400.
A unit test checks, for every level, that `cefr_level` of its lower edge + 1 and of its upper edge is
that level, so the filter and the shown level cannot disagree.

### Empty parameters mean "not set"

The client never sends an empty parameter, but a hand-written URL might. As with `q` and `genre`,
`level`, `from` and `to` arrive as `Option<String>`; blank becomes `None` before parsing, and a
non-blank value that does not parse as `Cefr` or `i32` is a 400. `sort` is an enum with a default, and
`sort=` is a 400 like any unknown value.

### URL and API share parameter names

The page URL and the API use the same names (`q`, `genre`, `level`, `from`, `to`, `sort`), so
`toSearchParams` serves both, as today. `FilmFilters` grows to `{ q, genre, level, from, to, sort }`,
all strings, empty meaning not set; `sort` is omitted when it is `captured`. Clearing the filters sets
everything but `sort` to empty.

### Controls

Following the existing toolbar inside `role="search"`:

- "Language level" (`NativeSelect`): All levels, A1, A2, B1, B2, C1, C2.
- "From year" and "To year": `Input type="number"` (role `spinbutton`), debounced like the search box,
  so typing "2015" does not filter by 2, 20 and 201 on the way. `SearchBox`'s debounce is generalized
  into a `DebouncedInput` used by all three.

The "no films match" state reads "No film matches these filters." with a "Clear filters" button.

### Sort by column header

The list is sorted by clicking the "Year" or "Language level" column header; there is no sort select.
Each sortable `TableHead` holds a `<button>` named by the column, and the `<th>` carries
`aria-sort="ascending"` or `"descending"` while that column is sorted, so screen readers announce the
order and tests find it by the `columnheader` role and its `aria-sort`.

One pure function, `nextSort(column, current)`, owns the click cycle. The first click gives the
column's most useful order, the second reverses it, the third returns to the default:

| Column | 1st click | 2nd click | 3rd click |
| --- | --- | --- | --- |
| Language level | `easiest` (ascending) | `hardest` (descending) | `captured` |
| Year | `newest` (descending) | `oldest` (ascending) | `captured` |

Clicking the column that is not sorted starts at its first click. The direction icons are Hugeicons,
`aria-hidden`: `ArrowUp01Icon` for ascending, `ArrowDown01Icon` for descending, and a muted
`ArrowUpDownIcon` on a sortable column that is not sorted. The API, the `sort` values and the URL are
unchanged.

*Alternative:* keep the "Sort" select beside the headers. Rejected: two controls for one state, and the
headers alone show both the choice and the direction.

## Risks / Trade-offs

- [The "no films match" state shows no table, so no sortable headers] → The sort cannot be changed
  there, but "Clear filters" keeps it and the list comes back with its headers.
- [Year inputs accept any number, including from > to] → The list just shows "no films match"; no
  validation message is worth its code here.
- [`NULLS LAST` with `vocabulary_95` and no index] → A full sort of one owner's films is trivial; no
  index until the list grows by orders of magnitude.
- [Renaming "Clear search" to "Clear filters" breaks the existing UI test] → Updated in the same step
  as the wording change.

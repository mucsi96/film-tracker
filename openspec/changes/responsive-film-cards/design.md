# Design

## Context

See proposal.md for why. The current state that shapes the approach:

- **Client.** `client/src/films/FilmsPage.tsx` renders a shadcn `Table` with clickable `SortableHead`
  column headers. The list's state (`q`, `genre`, `level`, `from`, `to`, `sort`) lives in the URL
  through `filters.ts`, and `setFilters` *replaces* the history entry. `App.tsx` renders a header with
  a one-item `mainPages` nav. The shadcn components are the `base-maia` style on Base UI. There is no
  `sheet`, `card` or `select` yet; the toolbar uses `NativeSelect`.
- **Server.**
  - `films/store.rs` builds the list with one raw SQL query. It already computes `word_count` and
    `known_word_count` per film, the latter from a `known_lemmas` array bound as `$7`.
  - `Sort::order_by` maps each sort to a fixed `ORDER BY` clause.
  - `language_level.rs` (687 lines) loads wordhoard into `word_frequencies` and `word_forms`. Its
    `score` ranks the counted words, computes the 95%/98% coverage, and returns the counted lemmas that
    `store::save` writes to `film_lemmas`.
  - `films/mod.rs` serves `/films/{id}/words.csv`.
- **Tests.**
  - `test/tests/films.ui.test.ts` asserts on table rows and column headers.
  - `test/db.ts` `createFilm` takes vocabulary fields.
  - Playwright has a single `Desktop Chrome` project.
- **Deploys** are rolling: for a while, old and new API pods run against the same database, and
  migrations run on start (forward-only).

## Goals / Non-Goals

**Goals:**

- One mobile-first layout per screen, built with Tailwind breakpoints and container queries. No
  separate phone and desktop component trees.
- Remove the scoring code and data completely, while keeping the frequency list as the word filter.
- Drop `word_frequencies.rank` and `word_forms.rank`. Nothing reads them once scoring is gone, so the
  frequency list shrinks to what the word filter needs: the listed lemmas and word forms.
- Each step ships on its own without a broken deploy (see the migration plan).

**Non-Goals:**

- Ranking unknown words for learning (a later change).
- Changing the Chrome extension, the capture payload or the NLP service.
- Infinite scrolling, pagination or virtualization. The list stays a single fetch.

## Decisions

### Cards: a CSS grid of `<article>`s in a labelled list

The list is `<ul aria-label="Films">` with one `<li><article aria-labelledby=…>` per film, laid out with
`grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]`. That gives one column at 375 px and four at 1400 px
inside `max-w-7xl`. Card internals use container queries (`@container`), so a card adapts to its column
width rather than to the viewport.

- **Why:** UI tests find a film with `getByRole("article", { name: title })`. This replaces the table
  assertions, and the testing skill's semantic-locator rule still holds.
- **Alternative:** keep the table and hide columns at breakpoints. Rejected in exploration, because a
  phone still needs a card layout, which means two layouts.

### Opening details: a stretched link, not a clickable `<article>`

The card title is an `<a href="?…&film=<id>">`. Its `::after` covers the card, so a click anywhere on
the card opens the film. The poster is decorative inside that hit area. The "Choose Learn Language
source groups in Settings" link inside a card sits above the overlay (`relative z-10`) and stays its
own link.

- **Why:** a `<button>` cannot contain the Settings link (no nested interactive content). A real link
  gives middle-click, copy link and keyboard focus for free.
- **Alternative:** an `onClick` on the article. Rejected: it isn't keyboard-reachable without extra ARIA.

### Open film in the URL, pushed (not replaced)

`useFilmFilters` gains `film`. Opening a film *pushes* a history entry and closing navigates back when
the entry was pushed by the app. A film id with no matching film in the loaded list renders no panel
and drops `film` from the URL (replace). Filters keep replacing.

- **Why:** the spec requires Back to close the details, while typing in search must not flood history.
- **Data:** the panel reads the film from the `useFilms` data already in the cache. There is no
  `GET /api/films/{id}`; YAGNI until a film can be open that the list doesn't contain.
- **Filtered-out film:** a film filtered out of the list is "not listed", so its details close. That
  is acceptable for a personal catalog.

### One responsive `Sheet` for the details

Add the shadcn `sheet` (Base UI dialog). Its content is styled `inset-0` (full screen) below `md` and
`inset-y-0 right-0 w-[30rem]` from `md` up, with Tailwind classes only. There is no `useMediaQuery` and
no swap between a Drawer and a Sheet.

- **Why:** one component, no hydration or resize flicker, testable at both viewports.
- **Focus and accessibility:** focus trap, Escape and `role="dialog"` named by the film title come
  from Base UI.

### Sort control is a `NativeSelect`

The toolbar's existing `NativeSelect` gets the options from the spec. "Most known" / "Least known" are
`<option disabled>` while `useLearnLanguageSettings` reports no source group. `filters.ts` keeps its
`toSort` fallback, so `?sort=easiest` from old links becomes `captured`, and `level` is simply no
longer read.

- **Why:** a native select is accessible on phones (it uses the OS picker) and is already used and
  tested here.
- **Removed code:** `nextSort`, `sortDirection` and `SortableHead` are deleted.

### Known-share sort in SQL

`Sort` gets `MostKnown` and `LeastKnown`. The order is
`known_word_count::float / NULLIF(word_count, 0) DESC|ASC NULLS LAST, f.captured_at DESC, f.id`, on the
columns the query already selects (wrapped in a sub-select, or repeating the expressions).

- **Learn Language unavailable:** without known lemmas every share is `NULL`, so the order falls back
  to recently captured, as the spec says. Learn Language is still asked once per list request, as today.
- **Wire names:** `mostKnown` / `leastKnown`, matching serde's `rename_all = "camelCase"` on `Sort`.

### Word filter replaces scoring

`language_level.rs` becomes `frequency_list.rs`. It keeps `load` and one public function,
`counted_lemmas(conn, &[Word]) -> Vec<(lemma, occurrences)>`. A word counts when `word_frequencies` has
its lemma or `word_forms` has its form: two `= ANY($1)` lookups that select only the matched words, not
their ranks. `Coverage`, `Score`, `Cefr`, `cefr_level` and the `coverage` math are deleted, along with
their unit tests.

- **Why:** this keeps the stored lemmas identical to today's, so known shares don't move. Today a word
  counts when either lookup finds a rank, which is the same membership test.

### Ranks are dropped from the frequency list

A forward-only migration drops `word_frequencies.rank` and `word_forms.rank`, leaving each table a
single primary-key column. In the same step, the loader stops reading ranks: `parse` keeps the lemma
and form columns of the wordhoard CSV, and `keep_best` gives way to de-duplicating the lowercased words.
The pinned release, its checksum check and the "store what is missing" rule stay as they are.

- **Order:** the lookups stop selecting ranks one step before the columns go (2.2, then 2.3). So an
  old pod never queries a dropped column during a rolling deploy.
- **Loading during a deploy:** an old pod still *writes* ranks when it loads the list, but it only
  loads into empty tables. On any database that has started before, the tables are already filled, so
  old pods insert nothing.
- **Alternative:** keep the columns. That was rejected: unused `NOT NULL` data and parsing code would
  outlive the feature they served.

### Unknown words endpoint

`GET /api/films/{id}/unknown-words.csv` replaces `words.csv`, behind the same `ReadFilms` guard:

- It reads the settings and asks Learn Language for known lemmas, as `list` does, without holding a
  connection while it waits.
- It filters `film_lemmas` with `lemma <> ALL($known)` in the existing ICU-collated query.
- **Errors:** no source group gives 409 (`AppError::Conflict`, added if missing); Learn Language
  failing gives 503. Today `known_lemmas` swallows failures into `None` for the list, so the endpoint
  needs the error. `LearnLanguage` gets a variant that returns `Result`, and `list` keeps mapping it to
  `None`.
- **File name:** `Content-Disposition` gives `<title> - unknown words.csv`, with the ASCII fallback
  `unknown-words.csv`.
- **Client:** the details render it as an `<a href>` without `download`, as today, for the UI-test
  gateway reason documented in `DownloadWords`.

### Header

The `mainPages` nav goes. "Film Tracker" becomes an `AppLink` to `/`. The header is
`flex items-center justify-between px-4 sm:px-6`. `NotFound` keeps its "Go to the films" link.

### Settings on narrow screens

The settings nav already stacks (`flex-col md:flex-row`); it gets `overflow-x-auto` and stays a
horizontal tab row above the section. The extension keys table renders as a `<ul>` of entries below
`md` and as the table from `md` up. That's two renderings of the same rows in one component, hidden
with `hidden md:table` / `md:hidden`, because a key table is genuinely tabular on desktop.

- **Alternative:** a list at every width. That's also fine; the implementer may choose it if the table
  adds nothing. The spec only fixes the phone behaviour.

### Phone viewport in Playwright

Add a second project, `phone`, on `devices["Pixel 7"]` (412 px; the specs' 375 px is checked with
`test.use({ viewport: { width: 375, height: 812 } })`) with `grep: /@phone/`. Only tests tagged
`@phone` run twice, which keeps the suite fast. "No sideways scrolling" is asserted as
`document.documentElement.scrollWidth <= innerWidth`.

### Responsive skill

`npx skills add wshobson/agents --skill responsive-design -p -y` adds it to `skills-lock.json` and the
skills `.gitignore` block. It also gets a row in AGENTS.md's table (UI / design), and a mention in
`openspec/config.yaml` `context` next to shadcn/ui so every plan applies it.

## Risks / Trade-offs

- **Rolling deploy vs. dropping columns:** an old pod still selecting `vocabulary_95` fails once the
  column is gone. → Stop reading and writing the columns in one release and drop them in a later one
  (separate checkboxes). Drop the check constraint with the columns. The rank columns follow the same
  rule.
- **A fresh database during a rolling deploy:** an old pod loading the list into empty tables after
  the rank columns are gone would fail its insert. → This only happens on a brand-new database (the
  test pod starts from one image at a time), and the pod restarts on the new image. Accepted.
- **Scores are lost for good:** they can't be rebuilt without re-scoring code. → Accepted: the feature
  is being removed, and lemmas (the input) are kept.
- **A known-share sort asks Learn Language on every list request:** same as today's counts, no new
  cost. → None needed.
- **A film id in the URL that is filtered out closes the panel:** this is surprising if the owner opens
  a film and then types a search that excludes it. → Accepted. Typing in search while the panel is
  open isn't possible, since the panel is modal.
- **The stretched link hides the RTL+ link from the card:** RTL+ is one more click away. → Accepted in
  exploration; "Open on RTL+" is the panel's first action.
- **Upstream skill changes:** `responsive-design` could change upstream. → It's pinned in
  `skills-lock.json` and updated deliberately with `npx skills update -p`.

## Migration Plan

1. The client stops showing and sending the level (old API still answers).
2. The API stops scoring, drops the level fields, parameter and sorts, and swaps the endpoints in their
   own steps. Columns stay but are no longer written. The word filter stops reading ranks.
3. A later release ships the migration that drops `films.vocabulary_95`, `films.vocabulary_98`,
   `films_vocabulary_check`, `word_frequencies.rank` and `word_forms.rank`, together with the loader
   that no longer parses ranks.

**Rollback:** before step 3, redeploying the previous image works (columns are nullable and unused).
After step 3, roll forward only.

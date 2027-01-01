# Design

## Context

See proposal.md for the motivation and the specs for the behavior. What shapes the approach:

- `GET /api/films` (`server/src/films/`) applies search, genre, years and sort in SQL. `store::list` also
  feeds the extension's badge shares, which must keep covering every film.
- `FilmsPage.tsx` takes the open film from the list response (`films.data.find(...)`), and drops it from
  the address when the response lacks it. A film the server filtered out would therefore close its own
  details the moment it is marked as watched.
- A re-capture updates `films` through `FilmRow`, which names the columns it overwrites.

## Goals / Non-Goals

**Goals:**

- Details stay open, with the date and the undo, when the mark moves the film out of the list.

**Non-Goals:**

- Editing the watched date, several viewings, or sorting by watched date.
- Marking from a card or from the extension, or marking automatically from RTL+ playback.
- Changing "Words to learn".
- Updating the badges of RTL+ pages that are already open.

## Decisions

### One nullable `films.watched_at timestamptz`

`NULL` means not watched, so state and date cannot disagree. A separate table would only pay off for
several viewings. `FilmRow` leaves the column out, so a re-capture keeps it without extra code. A time
rather than a date is stored, because only the browser knows the owner's time zone.

### `PUT` and `DELETE /api/films/{id}/watched`

Both take no body and answer 204, or 404 for an unknown film. `PUT` sets
`watched_at = coalesce(watched_at, now())` and `DELETE` sets `NULL`, so each is one idempotent `UPDATE`
whose row count tells whether the film exists. A `PATCH /films/{id}` with a body would need validation
and say no more.

Both use the `ReadFilms` extractor, as saving the settings does: there is one owner, and a new role would
need a change to the platform's app registration. Extension keys never pass it, and the CSRF layer
already covers both methods.

### The client applies the watched filter

The list response carries `watchedAt` for every film, and the client filters by it. The server gets no
`watched` parameter. This gives three things without further requests:

- the open film is looked up in the whole response, so its details survive the mark, a reload and a
  shared link
- "only watched films match" is known when the response has films but the filter leaves none
- switching the filter is instant

The alternative, filtering in SQL like the other filters, would need a second request for the open film
and another for the empty state. The cost is sending watched films that are not shown, which is small for
one owner's list. Posters load lazily and only for rendered cards.

`FilmFilters` gains `watched: "no" | "yes" | "all"`. The page URL carries `watched=yes|all` and leaves out
the default; an unknown value falls back to it, as with `sort`. The parameters shared with the API, and
the query key, leave `watched` out, so changing it does not refetch.

### The details wait for the saved state

The mutation invalidates the `["films"]` queries and stays pending until they have reloaded; the button is
disabled meanwhile. An optimistic update would have to patch every cached filter combination for little
gain. One button element changes its label, so keyboard focus stays on it, and "Watched on ..." is in a
`status` region, so a screen reader hears the change. A failure shows an `Alert` in the details.

### The badge element holds both badges

`FilmShare` gains `watched: bool`, not the time: the extension needs no more, and its key should read as
little as possible. The content script keeps one marked element per image, labelled for example "Saved in
Film Tracker, watched, 62% of words known". Inside it are one or two badges in a row, "Watched" first.
`showBadges` compares elements by that label, so a film that became watched is redrawn without new logic,
and the element still lets clicks through. Two separately positioned elements would need the width of the
other to sit side by side, and twice the bookkeeping.

"Watched" is neutral, DESIGN.md's `surface-2` with `ink` text, so the green share stays the eye-catcher.

### Markup

- Toolbar: a `NativeSelect` labelled "Watched", next to the genre.
- Card: a check icon with the text "Watched" under the film's facts, in theme colors. Not color alone.
- Empty state: the existing `Empty`, titled "Only watched films match", with a "Show watched films" button.

## Risks / Trade-offs

- [A film seems to vanish after it is marked] → The details stay open with the undo, and the "Watched"
  filter is always visible in the toolbar.
- [An accidental undo loses the original date] → Accepted: marking again stores the current time.
- ["Watched" and the share do not fit on a narrow RTL+ card] → The row is about 120 px wide; 1.3 checks it
  on real RTL+ pages.
- [An open RTL+ tab shows the old state after a change in the web app] → Accepted: a reload updates it.
- [One filter is applied in the client, the others on the server] → A comment at the filter says why.

## Migration Plan

One forward-only migration adds the nullable column without a default, so it does not rewrite the table.
The migrations run when the server starts. The previous server version ignores the column, so rolling
back needs no database change. Server and client ship in the same step; until the new client is loaded,
the old one ignores `watchedAt`. The extension is updated separately, in either order: an old one ignores
`watched`, and a new one treats a missing `watched` as not watched.

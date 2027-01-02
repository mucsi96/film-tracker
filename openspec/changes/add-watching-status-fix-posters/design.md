# Design

## Context

See proposal.md for the motivation and the specs for the behavior.

**Why some posters are the RTL+ logo.** The two HAR files hold only image requests, and in them both films load
their own art, so RTL+ has the right images. The difference is in the program page the extension reads
`og:image` from (`extension/src/capture/collector.ts`):

- Fetched without a session, as the collector does with `credentials: "omit"`, the program pages of the failing
  film (`p_454`) and the working one (`p_275124`) both name the right key art, a JPEG of 36 KB and 70 KB.
- To a signed-in visitor the `og:image` is the RTL+ logo (found in `add-film-capture-dashboard`).
- RTL+ sends the page with `cache-control: max-age=600` and `vary: Accept-Encoding`, without `Cookie`. So for
  ten minutes Chrome may answer the sessionless fetch with the signed-in page from its HTTP cache. In Chromium
  161, with a server sending those headers, it does: after a visit to the program page the fetch got the
  signed-in page, and with `cache: "no-store"` the sessionless one.

So a film gets the logo when its program page was loaded as a page (opened directly, in a new tab, or
reloaded) within ten minutes before the capture, and its key art when it was reached inside the app. One link
is inferred: the headers of the signed-in page were not seen, as the HAR files do not hold it. Step 1.1 checks
it on RTL+.

**What shapes the status.** `films.watched_at` is the only stored state. The API returns every film, and the
client applies the watched filter (`filterByWatched`), so that the open film's details survive being filtered
out. Extensions are updated by hand, so an old one must keep working with the new API.

## Goals / Non-Goals

**Goals:**

- A poster that does not depend on what the browser has cached.
- Three statuses that cannot contradict each other, without breaking the API or saved links.

**Non-Goals:**

- Finding or repairing stored logo posters automatically. Capturing the film again replaces them.
- Recognizing the logo by its content or address.
- Storing when a film was started, or setting "Watching" from playback or from the extension.
- Setting the status from a card.

## Decisions

### The program page is fetched with `cache: "no-store"`

It is added to the `fetch` that already has `credentials: "omit"`. The fetch then neither reads the cached
signed-in page nor leaves its own sessionless copy for the owner's next visit, which `reload` would. Both the
year and genres and the poster come from that page, and it is loaded once per capture, so the lost caching
does not matter. A made-up query parameter would also miss the cache, but less clearly.

### The regression test uses Chromium's real cache

Playwright turns the HTTP cache off as soon as a context has a route, so the existing extension fixture cannot
show the bug. The test therefore gets its own context without routes: a small HTTPS server in
`test/extension.ts` forwards to the mock RTL+, `--host-resolver-rules` maps the two RTL+ hosts to it, and
`--ignore-certificate-errors-spki-list` trusts its self-signed certificate, generated for the run with
`openssl`. Plain `--ignore-certificate-errors` does not work, as Chromium does not cache such responses. This
setup was tried out and shows the bug with the default cache mode and the fix with `no-store`. The mock sends
RTL+'s two cache headers with program pages. The test opens the program page, plays the film, captures it and
compares the stored poster file, so it needs no web app sign-in, which would add routes.

### A `watching` column next to `watched_at`

`films.watching boolean NOT NULL DEFAULT false`, with a check constraint that a film is not both watching and
watched. Not watched is neither. A `status` text column would repeat what `watched_at` already says and need a
constraint for each combination. A `watching_since` time would store something nobody asked for. `FilmRow`
leaves the column out, so a re-capture keeps it.

### `PUT` and `DELETE /api/films/{id}/watching`

They mirror `/watched`: no body, 204 or 404, `ReadFilms`, idempotent, one `UPDATE` each.

| Request | `watching` | `watched_at` |
| --- | --- | --- |
| `PUT /watching` | `true` | `NULL` |
| `DELETE /watching` | `false` | unchanged |
| `PUT /watched` | `false` | kept, or now |
| `DELETE /watched` | unchanged | `NULL` |

One `PUT /status` with a body would be a little neater, but would replace requests that were added a day ago
and work. The film list and the extension's shares gain `watching: bool` beside what they have, so older
clients and extensions ignore it.

### One "Status" select in the details

A `NativeSelect` replaces the button. With three statuses, buttons would need two at a time with changing
labels; a select shows the status and the choices, and keeps the keyboard focus. The client derives the status
from `watching` and `watchedAt` in one function, used by the select, the filter and the cards. Going to "Not
watched" sends the `DELETE` of the current status.

While a change is saved, the select shows the chosen status and stays enabled, as a disabled one would lose
focus. The mutations run one after the other (`scope`). As today, a change is pending until the films have
loaded again, and a failure shows the `Alert` and the saved status. "Watched on ..." stays in its `status`
region.

### The client filters by status and puts films being watched first

`filterByWatched` becomes the one function that filters by status and moves the films being watched to the
front, keeping the API's order within both parts. Doing it in SQL would change every sort for something the
client can do with data it has.

The filter stays one select, renamed "Status". Checkboxes for each status would allow two more combinations,
"Watching and watched" and "Not watched and watched", which nobody needs, for a wider toolbar. Its URL
parameter keeps the name `watched` and its values `yes` and `all`, so saved links work. `watching` and `no`
are new, and the default is left out.

"Only watched films match" stays tied to the default filter, which hides exactly the watched films. With
"Watching" or "Not watched" an empty list is "No films match", with "Clear filters".

### The yellow badge

`warn-soft` with `warn-soft-foreground`, DESIGN.md's tone for badges and already in the theme. The card shows
it where a watched film says "Watched", with the text, so the color is not the only sign. On RTL+ it takes the
place of the grey "Watched" badge, with the same values written out as the other badges' are. Its label reads
"Saved in Film Tracker, watching, 62% of words known", by which `showBadges` already notices changes.

## Risks / Trade-offs

- [The signed-in page may be cached for another reason than assumed] → `no-store` bypasses the browser's cache
  whatever the headers. Step 1.1 repeats the failing order on RTL+ before it is merged.
- [Films keep their logo until they are captured again] → Accepted, as only the owner can tell which they are.
  The pull request of 1.1 says what to do.
- [Choosing "Watching" for a watched film loses its date] → Accepted: a film being watched has none, and
  finishing it stores the new one.
- [Films being watched stay on top of "Newest" and the other sorts] → Intended. "Not watched" hides them.
- [The TLS test setup is more than the one-word fix] → It is kept to one fixture, and it is the only way to
  catch this bug coming back.

## Migration Plan

One forward-only migration adds the column with a constant default, which does not rewrite the table, and the
constraint, which every stored film meets. Server and client ship in the same step. The extension is updated
separately, in either order: an old one ignores `watching`, and a new one treats a missing `watching` as false.
Rolling the server back needs no database change, except that the older version cannot mark a film as watched
while it is being watched, because of the constraint.

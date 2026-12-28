# Design

## Context

- The extension talks to the API only from its service worker (`extension/src/background.ts`), which
  holds the key. The only code in RTL+ pages before a click is `watcher.js`, in the page's own (`MAIN`)
  world. The manifest already covers `https://plus.rtl.de/*` for content scripts.
- `GET /api/films` already computes `wordCount` and `knownWordCount` (`LIST_SQL` in
  `server/src/films/store.rs`), but needs the platform sign-in and does not return the program id.
- In production the gateway lets only the exact path and method `POST /api/extension/films` past the
  sign-in (`excluded_routes` in `p07/film_tracker.tf`).

RTL+ was inspected signed out on 2026-12-28 (start page, films overview, a program page, search), plus
three snippets of the signed-in page from the owner. Class names are generated and useless as hooks. What
is stable:

| Shape | Markup | Link |
| --- | --- | --- |
| Poster card (2:3), search result | `article > a > picture` | program page, around the picture |
| "Top 10" card (3:4) | `article > a > div > picture` | program page, around the picture |
| Wide card (16:9), "continue watching" | `article > div > picture`, link in a sibling `div` | program or player page, beside the picture |
| Large header (jumbotron) | no `article`; `div > div > picture` (the title logo), link among the buttons | program or player page, beside the picture |
| Text links at the page bottom | `a` without a picture, many in one block | program page |

Program links are `/<slug>-p_<programId>`, player links `/<slug>-p_<programId>/video/<slug>-c_<clipId>`.

A prototype script put a badge on all of these on the live site. All badges had the right film, also
after moving to another page inside RTL+ and back.

## Goals / Non-Goals

**Goals:**

- One rule that finds a film's image in every shape, without RTL+ class names.
- The number on the badge comes from the same query as the web app's.

**Non-Goals:**

- Badges on the player page, which shows no film image.
- A message on RTL+ that explains missing badges. The toolbar button already reports a missing or
  rejected key.
- Live updates in other open tabs, or when known words change. A reload picks them up.
- Caching the shares in the extension.

## Decisions

### One rule finds the images: the smallest element with one film and a picture

`filmImages(root)` in `extension/src/capture/rtl.ts` is a pure function over a document. For each link
to a program or player page, it walks up from the link itself to the first element that contains a
`picture`. If that element holds links to only one program id, the first `picture` in it is the film's
image; otherwise the link has no image. It returns pairs of program id and the picture's parent element.

This covers every shape in the table. The text links share one block, so the first ancestor with a picture
holds many programs, and they are skipped. The function gets unit tests with one synthetic snippet per shape.
`PLAYER_PATH` is joined by a pattern for program pages in the same file. A longer path such as
`/<slug>-p_<id>/suche` is neither.

*Alternative:* `article` as the card. Rejected: the large header has none.

*Alternative:* match images by title. Rejected: titles are not unique, and the program id is what films
are stored under.

### The badge is an absolutely positioned child of the picture's parent

A `<span role="img">` is appended after the picture with `position: absolute; top: 8px; left: 8px`,
styled inline from `all: initial`, so RTL+ styles do not reach it. In every shape, the nearest
positioned ancestor is the card or header, so nothing about RTL+'s own elements is changed.
`pointer-events: none` lets clicks through to the link.

The text is "62%" or "Saved". The accessible name is "Saved in Film Tracker, 62% of words known" or
"Saved in Film Tracker". Colors are DESIGN.md's success badge (`success-soft` with `success-on`), 8px
radius and 14px/500 text, written as values as `toast.ts` does, because the extension has no theme CSS.
The percentage is `Math.floor(known * 100 / words)`, as in the web app.

On "Top 10" cards, the image starts below and right of the card's corner, so the badge sits in the
card's corner, just above the image. In the large header it sits in the header's corner over the key art, not
on the title logo.

*Alternative:* one overlay layer above the page. Rejected: it would have to track scrolling, carousels
and resizing.

### A content script in the isolated world, data through the service worker

A new content script, `badges.js` (`src/badges/badges.ts`), runs on `https://plus.rtl.de/*` in the default
isolated world. It sends one message to the service worker, which loads the settings, calls
`GET {apiOrigin}/api/extension/films` with the key and answers with the list, or with `null` when it is
not configured or the request fails (logged with `console.warn`). With `null` the page is left alone.

RTL+'s own scripts cannot send that message, since they have no access to `chrome.runtime` for this
extension, so neither the key nor the full list reaches the page.

*Alternative:* extend `watcher.js`. Rejected: it runs in the page's world, where it cannot message the
service worker, and would expose the list to the page.

### Badges are reconciled on every change of the page

After the first pass, a `MutationObserver` on `document.body` (`childList`, `subtree`, and the `href`
attribute) schedules one pass per animation frame. A pass compares `filmImages(document)` with the badges
present: it adds missing ones, updates changed ones and removes those whose card now shows another film.
A pass that changes nothing writes nothing, so it does not trigger itself. In the prototype, a page
with 245 cards took about 1 ms per pass.

### The first pass waits for RTL+ to take over its page

RTL+ sends HTML from its server and React then takes it over (hydration). A badge added before that makes
React log error #418 and render the page again. The prototype's badges survived that, but it is
avoidable work. In the measurements, hydration ended between 250 ms and 1 s after the `load` event.
So the first pass runs 1 s after `load`, while the request is sent at once. On a slow device it may still
come too early, with only that extra render as the effect, and the observer puts lost badges back.

*Alternative:* detect hydration by React's internal property names. Rejected: they are visible only in the
page's world and change between React versions.

### After a capture, the service worker tells the tab to ask again

When `submit` succeeds, the service worker sends the tab a message, and `badges.js` requests the shares
again and runs a pass. The owner goes back to the overview inside RTL+, and the film has its badge.
No `tabs` permission is needed to message a known tab id.

### `GET /api/extension/films` returns all saved films' counts

```json
[{ "programId": 277130, "wordCount": 2000, "knownWordCount": 1245 }]
```

- Behind `ExtensionKeyHolder`, on `CAPTURE_PATH`, which the CSRF layer already allows by path.
- It reuses `store::list` without a filter. `LIST_SQL` also selects `f.rtl_program_id`, kept out of the
  web app's JSON, and the handler maps each film to the three fields. Both numbers therefore always agree
  with the web app.
- The settings read and the Learn Language call, now inline in `list`, move into one helper both
  handlers call. The known-lemmas rules stay in one place.
- `ExtensionKeyHolder` records each use, so "last used" now includes badge requests. That is what the
  field says, so it is kept.

*Alternative:* the extension sends the program ids on the page and gets only those back. Rejected: it
means a request for each batch of cards RTL+ loads, where the whole list is small and fetched once per
page load.

*Alternative:* give the key access to `GET /api/films`. Rejected: it would open titles, descriptions and
casts to the extension key for three numbers.

### Gateway: exempt `GET` on the same path

`p07/film_tracker.tf` gets a second `excluded_routes` entry with the same path, service and port and the
method `GET`. The API still checks the extension key itself. This ships before the extension release that
uses it. Without the entry, the gateway answers the extension 401, and no badges are shown.

### Test pod

- The mock RTL+ start page gets a card for each shape in the table, a link that moves to another
  page inside the app and back, a button that adds a card, and one that changes a card to another film. Its
  program pages get the large header. All markup is synthetic.
- `FilmFixture` in `test/db.ts` gets an optional `programId`, so a test can save a film the mock shows.
- `signIn` leaves `/api/extension/films` alone for `GET` too, as the gateway then does.
- UI tests find badges by role `img` and accessible name within a card.

## Risks / Trade-offs

- [RTL+ changes its markup] → Badges disappear or move, and nothing else breaks. The rule needs only links with
  program ids and `picture` elements.
- [No badge can mean "not saved" or "Film Tracker not reachable"] → Accepted, to keep RTL+ free of
  messages. If every badge is missing, the toolbar button tells why on a player page.
- [RTL+'s scripts can read the badges in their page, and so which shown films are saved and their share]
  → Accepted: it is no secret worth hiding the badges for, and the key and the rest of the list stay out.
- [Signed-in pages could show their own mark in the top left corner; only three snippets of them were
  seen] → The step's screenshots cover the mock only, so the owner checks the start page, a "continue
  watching" card and a program page after installing the release (task 2.1).
- [A slow Learn Language delays the badges by up to its 2 s timeout] → They then say "Saved".

## Migration Plan

1. Deploy the server with the new read (task 1.1).
2. Add and apply the gateway exemption in `p07` (task 1.2).
3. Release the extension (group 2). The owner updates it as usual and reloads open RTL+ tabs. Chrome asks
   for no new permission.

Rollback: install the previous extension release. The read and the gateway entry can stay.

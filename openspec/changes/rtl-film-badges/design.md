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

For the words:

- `film_lemmas` holds each film's lemmas with their occurrences, and `film_sentences` its sentences.
- Many stored lemmas are wrong. spaCy's German models are trained on news, which has few second persons and
  commands, so their lemmatizer leaves "hast", "bist" and "nimm" as they are. Such forms are frequent and
  never match a known word.
- The part of speech from the same model is mostly right: "hast" and "nimm" are tagged as verbs.
- The word list gives each lemma's part of speech, rank and forms. The server stores only bare lemmas and forms.

## Goals / Non-Goals
## Goals / Non-Goals

**Goals:**

- One rule that finds a film's image in every shape, without RTL+ class names.
- The number on the badge comes from the same query as the web app's.
- Known share, badges, unknown words and words to learn all count the same dictionary words, also for films
  captured before.

**Non-Goals:**

- Badges on the player page, which shows no film image.
- A message on RTL+ that explains missing badges. The toolbar button already reports a missing or
  rejected key.
- Live updates in other open tabs, or when known words change. A reload picks them up.
- Caching the shares in the extension.
- Training or replacing the language model.
- Translations, articles, example sentences, or adding a word to Learn Language from the page.
- Filters, paging or a CSV download of the words to learn.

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

### The model tags the word, the word list gives its dictionary form

The NLP service returns, for each counted word, the model's lemma, the written form, the part of speech (`AUX` as
`VERB`) and the separated particle, if any. The service no longer joins the particle itself. A pure function in
`frequency_list.rs` picks the dictionary form from the list's entries, in this order:

1. The model's lemma, if it differs from the written form and the list has it with that part of speech, unless
   the best candidate of step 2 ranks more than 10 times higher ("weißen" at 1,395 against "wissen" at 40).
2. The best ranked lemma of that part of speech that has the written form, or is written like it.
3. The model's lemma, if the list has it with any part of speech.
4. The best ranked lemma of any part of speech that has the written form.
5. Otherwise the word is not counted.

With a particle, particle and result are joined ("aus" + "sehen"). If the list lacks the joined verb, the result
alone counts.

Measured on 65 short film-style sentences with 103 hand-checked words. They were written for this plan and lean
towards commands and second persons, so real films should do better on every row:

| Option | Correct | Memory |
| --- | --- | --- |
| Today (`de_core_news_md`, model's lemma) | 61 | about 570 MB |
| `de_core_news_lg`, model's lemma | 60 | about 1.1 GB |
| `de_dep_news_trf`, model's lemma | 60 | about 2.5 GB |
| **`de_core_news_md` with the rule above** | **90** | about 570 MB |
| `de_core_news_lg`, part of speech and list | 84 | about 1.1 GB |
| `de_dep_news_trf`, part of speech and list | 95 | about 2.5 GB |

The last two rows used an earlier variant of the rule that scored 89 with `md`.

*Alternative:* a larger model. Rejected: no model fixes the lemmas alone, and the transformer adds 5 words for
over four times the memory and almost 20 times the parsing time.

*Alternative:* correct by the word list alone, without the part of speech. Rejected: it scored 87 and turns nouns
into verbs ("Heirat" into "heiraten").

*Alternative:* correct when reading. Rejected: the part of speech is known only when the sentence is parsed.

### One table for the word list

`word_list (form, pos, lemma, rank)`, with the first three as primary key, holds about 149,000 rows: every form
with each lemma it belongs to, and each lemma as a form of itself. The migration only adds the table, and the API
fills it at startup when it is empty, as it does today. A capture reads the rows for its distinct forms and lemmas
in one query. The old tables stay until the recount is done, so the previous version keeps working during the
rollout, and are then dropped.

### Recount of saved films: a one-off operation, no committed code

As with the first backfill, the agent runs a throwaway program with the owner's go-ahead, through port forwards to
PostgreSQL and the NLP service. It is built against the server crate, so it uses the same function as a capture.
For each film it sends the stored sentences to the NLP service and replaces the film's `film_lemmas` in one
transaction. It first runs without writing and reports each film's word count and known share before and after.
A rerun gives the same result.

*Alternative:* recount at startup. Rejected, as the owner did for the first backfill.

### Words to learn: one query over the stored lemmas

`GET /api/recommended-words` (behind `ReadFilms`) answers at most 50 rows, in order:

```json
[{ "lemma": "befehl", "occurrences": 7 }]
```

It groups `film_lemmas` by lemma without the known ones, orders by the summed occurrences, then the number of
films, then alphabetically with the `und-x-icu` collation, and stops at 50. The number of films only breaks ties
and is not returned.

The settings check and the Learn Language call are those of the unknown words download: 409 without a source
group, 503 when Learn Language fails. They move from `unknown_words` into a helper both handlers use. No
connection is held while Learn Language answers.

*Alternative:* rank by the number of films, so a word one film repeats cannot rank high. Rejected: the owner
asked for occurrences across all films.

*Alternative:* store totals. Rejected: the sum over one owner's films is cheap, and totals would have to
follow every capture.

### A page of its own, linked from the film list

"Words to learn" lives at `/words-to-learn`. The link sits beside the "Films" heading, since the header has no
page navigation by requirement. The page has one three-column table (position, word, occurrences), which fits
a phone as it is. `useLearnLanguageStatus` moves from `FilmsPage.tsx` to `settings/api.ts`, so both pages can
tell "not set up" apart, and the words are requested only once a source group is chosen. Words are shown in
lowercase, as in the CSV download.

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
- [Some words stay wrong: a command the model takes for a noun ("Halt die Klappe!" counts "halt"), and "gefallen",
  which the list knows as a verb only as a form of "fallen"] → Accepted: far fewer than today. The unknown words
  download shows them.
- ["% known" of saved films changes at the recount] → Intended. The dry run shows each change first.
- [The server and the NLP service change together, and a capture between the two deployments can fail] → Nothing is
  saved then, and capturing the film again works.
- [Basic words such as "ich" lead the list while Learn Language does not know them] → That is correct by the
  definition of known. Marking them known in Learn Language removes them.
- [One film that repeats a word can push it up] → Accepted, as the ranking is by occurrences. It evens out
  with more films.
- [If GitHub is down, the new version does not start until the word list downloads] → The previous version keeps
  running.

## Migration Plan

1. Deploy the server with the new read (task 1.1).
2. Add and apply the gateway exemption in `p07` (task 1.2).
3. Release the extension (group 2). The owner updates it as usual and reloads open RTL+ tabs. Chrome asks
   for no new permission.
4. Deploy the dictionary forms (task 3.1), then recount the saved films (task 3.2), then drop the old word list
   tables (task 3.3). This does not depend on steps 1 to 3.
5. Deploy the words to learn (group 4) after the recount.

Rollback: install the previous extension release. The read and the gateway entry can stay. Until task 3.3 the
previous server version works with the added table, together with the previous NLP service. The recounted lemmas can
stay.

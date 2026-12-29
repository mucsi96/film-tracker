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
- The wordhoard list was added to rank words by frequency. The ranks are gone. Today the list only filters out names
  and typos, and its word forms are stored so that wrong lemmas such as "hast" pass that filter.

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
- Training a language model, or replacing spaCy, which still splits sentences and finds separated particles.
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

A `<span role="img">` is appended after the picture with `position: absolute; top: 8px; right: 8px`,
styled inline from `all: initial`, so RTL+ styles do not reach it. In every shape, the nearest
positioned ancestor is the card or header, so nothing about RTL+'s own elements is changed.
`pointer-events: none` lets clicks through to the link.

The text is "62%" or "Saved". The accessible name is "Saved in Film Tracker, 62% of words known" or
"Saved in Film Tracker". Colors are DESIGN.md's success badge (`success-soft` with `success-on`), 8px
radius and 14px/500 text, written as values as `toast.ts` does, because the extension has no theme CSS.
The percentage is `Math.floor(known * 100 / words)`, as in the web app.

On "Top 10" cards, the image starts below the card's top edge, so the badge sits in the card's top
right corner, over the image's upper edge. In the large header it sits in the header's corner over the key art, not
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

### HanTa gives the dictionary form, spaCy the sentence

The NLP service adds HanTa (Hanover Tagger), a trained tagger and lemmatizer that works from the parts of a word, so
it also handles forms and compounds it has never seen. Each sentence is parsed by spaCy as today, and its tokens are
tagged by HanTa. `lemmas.py` then decides per token:

- **Lemma**: HanTa's for verbs and nouns, and for any word HanTa tags as a finite verb or a command. spaCy's for all
  other words, where it is better with pronouns and articles. A separated particle is joined in front, as today.
- **Names**: a word is a name, and not counted, when spaCy tags it as a proper noun, unless HanTa tags it as a finite
  verb or a command ("Brauchst", "Frag"). It is also a name when HanTa tags it as one and spaCy does not see a verb
  ("Hahnbert").
- Numbers, punctuation, interjections and the contracted "es" are left out as today.

The service returns only `lemmas` per sentence. The server counts them and looks nothing up.

Measured on 202 hand-checked words in 105 short film-style sentences written for this plan. The first set leans
towards commands and second persons, the second is everyday dialogue:

| Option | First set (103) | Second set (99) |
| --- | --- | --- |
| Today: spaCy `md` | 61 | 83 |
| Stanza | 82 | 95 |
| simplemma (dictionary lookup) | 87 | 98 |
| HanTa for every word | 94 | 99 |
| **HanTa and spaCy as above** | **95** | **98** |

HanTa for every word scores the same in total, but gives worse lemmas for pronouns and articles ("mir" as "sich",
"jeden" as "jed"), which this test did not score. In 20 more sentences with names, none was counted. HanTa adds about
0.3 s per 1,000 sentences.

A whole film ("The Royal Nanny", 1,501 sentences) took about 2 s and showed mistakes the short sentences did not: the
character name "Stall" was counted 10 times, "Danke" became "danken" 11 times, and "Nanny" was taken for a name in 10
of 11 places.

*Alternative:* spaCy's larger models. Rejected: their own lemmas are no better (60 of 103), at two to four times the
memory.

*Alternative:* Stanza. Rejected: less accurate here, slower, and it needs PyTorch (about 700 MB).

*Alternative:* an LLM (GPT-6.2 Sol, tested on the same film). Rejected by the owner. Asked for grouped counts of the
whole film, it counted wrongly ("nicht" 77 and 83 times instead of 105). Asked for the lemma of each word, with code
counting, it made fewer mistakes than HanTa and spaCy: of 150 differences checked by hand, about 15 were its mistakes
and about 70 theirs. It took 25 to 28 s and $0.19 per film, gave slightly different lemmas on each run, and would send
the subtitles to OpenAI and make captures depend on it.

*Alternative:* the word list with the part of speech. Rejected by the owner, and less accurate (90 of 103).

### The word list is removed from the code and its history

`frequency_list.rs`, its call at startup and the `zip` dependency are deleted. The migrations
`create_word_frequencies` and `create_word_forms` are deleted, and so are the two `ALTER TABLE` lines for them in
`drop_scores_and_ranks`. A new database, such as the test pod's, then never has the tables. In production those
migrations are already applied, and Diesel runs only migrations it has not recorded, so the API changes nothing
there at startup.

*Alternative:* a new migration that drops the tables. Rejected by the owner: it would run in the API at startup.

### Production is changed through p07's PostgreSQL script

No code for this is committed. With the owner's go-ahead, after the new NLP service and server are deployed, the agent:

1. Reads each film's id, `captured_at` and sentence texts through
   `~/p07/scripts/postgres_shell.sh film-tracker`, which runs SQL from its standard input.
2. Sends the sentences of each film to the released NLP image, run locally with Podman, and counts the lemmas.
3. Writes one SQL file. In one transaction it replaces the `film_lemmas` of each film whose `captured_at` is unchanged,
   so a film captured in the meantime keeps its newer words. It ends with a summary per film: words before and after.
4. Runs the file with `ROLLBACK` at the end and shows the owner the summary and the most frequent new lemmas.
5. After the owner agrees, runs it with `COMMIT`.
6. Drops the tables, also through the script:

```sql
BEGIN;
DROP TABLE word_frequencies, word_forms;
DELETE FROM __diesel_schema_migrations
WHERE version IN ('202612201008190000', '202612201500000000');
COMMIT;
```

The files hold subtitles. They stay in a private temporary folder, are never committed, and are deleted at the end.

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
- [Signed-in pages could show their own mark in the top right corner; only three snippets of them were
  seen] → The step's screenshots cover the mock only, so the owner checks the start page, a "continue
  watching" card and a program page after installing the release (task 2.1).
- [A slow Learn Language delays the badges by up to its 2 s timeout] → They then say "Saved".
- [Some words stay wrong: commands read as nouns ("Halt die Klappe!" counts "halt"), "gefallen" as a participle, and
  "Essen" the meal, which is taken for the city] → Accepted: far fewer than today. The unknown words download shows them.
- [Without the list, names both models miss, typos and dialect count as words, and a name said often can reach the top
  50, as "Stall" with 10 occurrences could] → Accepted. The trial run in production lists the most frequent lemmas, so
  the owner sees such names before the commit.
- [Real words taken for names, such as "Nanny", are not counted] → Accepted: they are missing from "% known" and from the
  words to learn.
- [Compounds the list lacked now count, which can lower "% known"] → Intended: they are words of the film. The summary
  shows the change first.
- [HanTa has one maintainer] → It is pure Python, pinned, and works offline. It is used only in `lemmas.py`.
- [Basic words such as "ich" lead the list while Learn Language does not know them] → That is correct by the
  definition of known. Marking them known in Learn Language removes them.
- [One film that repeats a word can push it up] → Accepted, as the ranking is by occurrences. It evens out
  with more films.
- [After the tables are dropped, the server version from before task 3.2 cannot run] → They are dropped last, once the
  new version has run in production.

## Migration Plan

1. Deploy the server with the new read (task 1.1).
2. Add and apply the gateway exemption in `p07` (task 1.2).
3. Release the extension (group 2). The owner updates it as usual and reloads open RTL+ tabs. Chrome asks
   for no new permission.
4. Deploy the new lemmas (task 3.1) and the server without the word list (task 3.2). Then recount the saved films and
   drop the tables through p07's script (task 3.3). This does not depend on steps 1 to 3.
5. Deploy the words to learn (group 4) after the recount.

Rollback: install the previous extension release. The read and the gateway entry can stay. The previous server can be
deployed again until the tables are dropped in task 3.3. The recounted lemmas can stay.

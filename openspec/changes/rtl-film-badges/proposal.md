# Proposal

## Why

While browsing RTL+, the owner cannot tell which films are already in Film Tracker or how much of
their German the owner knows. Finding out means switching to the web app and searching for each film.

The owner also cannot tell which words to learn next. Each film's unknown words can be downloaded, but
nothing shows which of them come up most across all films, and so would help most with watching them.

## What Changes

- On RTL+ pages, the extension puts a badge in the top left corner of the image of every film that is
  saved in Film Tracker. The badge shows the share of the film's words the owner knows, such as "62%",
  the same number the web app shows.
- A saved film whose share is not available (Learn Language down or not set up, or a film without
  words) gets a badge that says "Saved", so a badge always means "already imported". A film that is not
  saved gets no badge.
- Badges appear on poster cards, wide cards such as "continue watching", the "Top 10" cards and the
  large film header on overview and detail pages. They follow the page as it loads more cards or moves
  to another page without a reload.
- After a capture, the film gets its badge without reloading RTL+.
- The API gets a read for the extension: for every saved film its RTL+ program id, word count and known
  word count, and nothing else. It accepts the extension key.
- The web app gets a "Words to learn" page, linked from the film list. It shows the 50 words the owner does
  not know that occur most often across all captured films, each with its number of occurrences.
- For these recommendations, wrongly stored lemmas count as their dictionary form ("hast" as "haben"), so
  words the owner knows do not fill the list. Films do not have to be captured again.

## Capabilities

### New Capabilities

- `film-badges`: the badges the extension shows on RTL+ film images, and the film shares the API gives
  the extension for them.
- `word-recommendations`: the words to learn next, ranked by their occurrences across all films, and the
  page that shows them.

### Modified Capabilities

- `film-catalog`: extension keys still grant no access to the film list or posters, but the requirement
  names the one exception: each saved film's program id and word counts.

## Impact

- **Server**: `GET /api/extension/films`, on the path captures are posted to, behind the extension key.
  No migration: `films.rtl_program_id` and the word counts exist already.
- **Server, words to learn**: `GET /api/recommended-words`, behind the sign-in. One migration empties
  `word_forms` and adds each form's lemma. The API downloads the pinned word list again on its next start.
- **Web app**: a new page at `/words-to-learn` and a link to it on the film list.
- **Extension**: a second content script on `https://plus.rtl.de/*`, and a message to the service
  worker, which keeps the key. No new permission, so Chrome does not ask the owner to accept anything.
- **Gateway (other repository, `p07`)**: only `POST /api/extension/films` skips the platform sign-in
  today. `GET` on the same path has to be added to `excluded_routes` in `film_tracker.tf` and applied.
  Until then no badges appear in production.
- **Extension keys page**: "last used" now also moves when the owner browses RTL+, not only on a capture.
- **Test pod**: the mock RTL+ start page gets film cards in the shapes RTL+ uses.

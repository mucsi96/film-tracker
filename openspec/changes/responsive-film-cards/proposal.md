# Proposal

## Why

The film list is a nine-column table that only works on a wide desktop screen. Even there it cuts off
the description and wraps every cell (issue #125). The language level next to the known-words share
duplicates it, and it is the less useful of the two: the share says how much of a film *this* learner
already knows. The owner also wants to browse films on a phone, and the word list they need is the
words they don't know yet, not all of them.

## What Changes

- The film list becomes a mobile-first grid of cards: poster, title, year, duration, genres and the
  known-words share. It shows one column on a phone and more on wider screens. The table and its column
  headers go away.
- Choosing a card opens the film's details: a side panel on wide screens and a full-screen panel on
  narrow ones. It shows the poster, title, year, duration, genres, cast, description, the known-words
  share, "Open on RTL+" and "Download unknown words". The open film is kept in the page URL, so Back
  closes it and a link reopens it.
- Sorting moves from clickable column headers to one sort control with Recently captured, Newest,
  Oldest, Most known and Least known. The last two sort by the known-words share and are only offered
  once Learn Language is set up.
- **BREAKING** The language level goes: the CEFR level, the 95% and 98% scores, the level filter, the
  Easiest/Hardest sorts, their list API fields and parameters, and the stored scores. The wordhoard
  frequency list stays, and it still decides which words count as a film's words.
- **BREAKING** "Download words" (every lemma) is replaced by "Download unknown words": only the lemmas
  Learn Language does not know, still sorted alphabetically. The `/api/films/{id}/words.csv` endpoint is
  replaced by `/api/films/{id}/unknown-words.csv`.
- The header loses its one-item "Films" navigation. The app name leads to the film list instead.
- Settings (its navigation, the Learn Language section and the extension keys) fits a phone screen.
- The `responsive-design` agent skill (wshobson/agents) is installed for this and later UI work.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `film-catalog`: cards replace the table. The changes:
  - film details panel kept in the URL
  - sort control with a known-share sort
  - language level, level filter and difficulty sorts removed
  - RTL+ link and word download moved into the details
  - the header leads to the list
  - the layout adapts to the screen width
- `film-words`: the word-counting rules move here from `language-level`, reduced to "a word counts when
  its lemma or its written form is on the frequency list". The all-words CSV is replaced by the
  unknown-words CSV.
- `language-level`: every requirement is removed. Its word-counting rules move to `film-words`; scoring
  and CEFR levels are dropped.
- `settings`: the settings navigation, the Learn Language section and the extension keys fit a narrow
  screen. The header no longer has a page navigation.

## Impact

- **Client:**
  - `client/src/films/` is rewritten (cards, sort control, details panel, filters without level).
  - `App.tsx` header changes.
  - `settings/` and `extension-keys/` get narrow layouts.
  - A shadcn `sheet` component is added.
- **Server:**
  - `language_level.rs` shrinks to the frequency-list word filter (scoring and CEFR go).
  - `films/store.rs` changes the list query, sorts and filter.
  - `films/mod.rs` swaps the words endpoint for unknown words and drops the `level` parameter.
  - A forward-only migration drops `films.vocabulary_95`, `films.vocabulary_98` and their check
    constraint.
  - `word_frequencies` and `word_forms` stay, but lose their unused `rank` columns, and the loader
    stops parsing ranks.
- **API:**
  - `GET /api/films` loses `cefrLevel`, `vocabulary95`, `vocabulary98`, the `level` parameter and the
    `easiest`/`hardest` sorts.
  - It gains the `mostKnown`/`leastKnown` sorts.
  - `words.csv` is replaced by `unknown-words.csv`.
- **Tests:**
  - `test/tests/films.*`, `settings.ui`, `extension-keys.ui` and `film-capture.*` are updated.
  - `test/db.ts` fixtures lose the scores.
  - Playwright gains a phone-sized project.
- **Repo:**
  - `skills-lock.json`, `.gitignore` skills block, AGENTS.md skills table, `openspec/config.yaml`
    context.
- **Extension:** unaffected.

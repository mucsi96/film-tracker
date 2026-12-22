# Proposal

## Why

The film list tells the owner how hard a film's German is for learners in general, but not how much of
it the owner already knows from the Learn Language app. The owner also cannot check what the language
processing extracted from a film's subtitles, because the lemmas are thrown away after scoring. And
there is no way to go from a listed film to watching it on RTL+.

## What Changes

- The poster and the title in the film list link to the film's RTL+ detail page, opened in a new tab.
  The detail page is not the player page the film was captured from. The list API returns each film's
  detail page URL, derived from the stored player URL, so films captured earlier get it too.
- A capture stores the film's counted lemmas with their number of occurrences, the same words the
  language level is scored from. A re-capture replaces them.
- Films captured before this change get their lemmas through a one-off production backfill. It runs the
  stored sentences through the NLP service and writes them with a throwaway script, using `kubectl` and
  the p07 PostgreSQL access. No code is added for it.
- Each film in the list offers a "Download words" CSV: header `lemma,occurrences`, one row per lemma,
  sorted alphabetically by lemma.
- The list shows a "Known words" column: the share of the film's distinct lemmas that the owner knows
  in Learn Language, as a bar with the percentage and "N of M words". Known means listed in Learn
  Language's known words or on any of its cards of the chosen card type in the chosen source groups,
  whatever the card's state. Until source groups are chosen, the column links to Settings instead.
- The header gets an avatar with the owner's initials, as in Learn Language. Its menu shows the
  owner's name and leads to a new Settings page. Settings has a "Learn Language" section, where the
  owner ticks the source groups and picks the card type that count, saved on each change, and an
  "Extension keys" section, which replaces the "Extension keys" page in the header navigation.
- The API gets the known lemmas from a new Learn Language endpoint outside its public `/api` path.
  Only the cluster can reach it: it is not routed publicly. When Learn Language cannot be reached, the list still loads and the
  column says the known words are unavailable.

## Capabilities

### New Capabilities

- `film-words`: the lemmas stored per film and their occurrences, the CSV word list, and the share of a
  film's lemmas the owner knows according to Learn Language.
- `settings`: the profile menu behind the header avatar, the Settings page with its sections, and the
  Learn Language source groups and card type the owner chooses there.

### Modified Capabilities

- `film-catalog`: the list links each film's poster and title to its RTL+ detail page, shows its known-words share,
  and offers its word list for download. The list response carries the RTL+ detail URL and the word counts.

`extension-auth` keeps its requirements: its page only moves into Settings, which the `settings`
capability describes.

## Impact

- **Server**: a migration adds `film_tracker.film_lemmas`. The capture stores lemma counts in its
  transaction. `GET /api/films` gains `rtlUrl`, `wordCount` and `knownWordCount`. The new
  `GET /api/films/{id}/words.csv` needs the owner's sign-in. A migration adds
  `film_tracker.learn_language_settings`, read and saved through `GET` and `PUT
  /api/settings/learn-language`. `GET /api/learn-language/word-sources` passes on the source groups
  and card types Learn Language offers. A new client calls Learn Language, at the address in the new
  required setting `LEARN_LANGUAGE_URL`.
- **Client**: the film list gets links, a "Known words" column and a download link. The header gets
  the avatar and its profile menu, and a Settings page holds the Learn Language section and the
  extension keys, whose page moves from `/extension-keys` to `/settings/extension-keys` (the old
  address redirects).
- **Test pod**: a mock Learn Language container with control endpoints, and fixtures in `test/db.ts`
  for a film's lemmas and the Learn Language settings.
- **Deployment**: `scripts/deploy.sh` sets `LEARN_LANGUAGE_URL` to Learn Language's in-cluster address.
  After the first deploy, the owner chooses the "german" group and vocabulary cards in Settings.
- **Helm chart (`k8s-helm-charts`, task 3.1), BREAKING**: `spring_app` drops `basePath` and the
  separate actuator port. The route always forwards `/api`, the app sets no servlet context path, and
  the probes call actuator on port 8080 outside `/api`. The other apps on the chart migrate through
  issues raised in their repositories.
- **Learn Language (other repository, tasks 3.2 and 3.3)**: `/api` moves from the servlet context path to its
  controller mappings, so its public URLs stay the same. A `GET /internal/known-lemmas` endpoint
  returns the known lemmas for the source groups and card type the caller names, and a
  `GET /internal/word-sources` endpoint lists the source groups and card types to choose from. Both
  sit outside the routed `/api` prefix, so only the cluster can reach them.
  It ships before the Film Tracker side, which shows the known words as unavailable whenever it cannot
  reach the endpoint.
- **Production data**: the one-off backfill inserts lemma rows for films that have none. It changes
  nothing else.

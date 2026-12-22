# Design

## Context

- The capture (`server/src/films/capture.rs`) gets each sentence's lemmas and written forms from the NLP
  service. It ranks them with `language_level::score` and stores only the two scores, so the lemmas are
  lost. `store::save` replaces a film's sentences, genres and score in one transaction.
- `GET /api/films` is one raw SQL statement (`LIST_SQL` in `server/src/films/store.rs`) with nullable
  binds and a fixed `ORDER BY` per sort. Posters are served same-origin at `/api/films/{id}/poster`
  behind `ReadFilms`, so a plain `<img>` or `<a href>` carries the sign-in.
- `films.rtl_url` is stored on capture, but the list does not return it. It is the player page,
  `https://plus.rtl.de/<path>-p_<programId>/video/<slug>-c_<clipId>`, as the extension reads it in
  `parsePlayerUrl` (`extension/src/capture/rtl.ts`). The film's detail page is the same address up to
  the `-p_<programId>` segment, which `parsePlayerUrl` already calls `programUrl`.
- Learn Language (`~/learn-language`, Spring) keeps `learn_language.known_words(word)` (lowercase) and
  `learn_language.cards`, whose `data->>'word'` is a dictionary form such as "das Haus", "abfahren" or
  "(sich) freuen". Its `ContentTextService.matchingKeys` already turns a card word into the lowercase
  keys it matches: no article, and "(sich) freuen" gives "(sich) freuen", "sich freuen" and "freuen".
- Every app has its own PostgreSQL role, which owns its schema with `PUBLIC` revoked
  (`k8s-modules/setup_postgres_schema`). The owner chose an internal endpoint over a cross-schema grant.
  Learn Language is the `learn-language-server` release in the `learn-language` namespace, routed
  publicly under `/api` on its host.
- Learn Language's header has an avatar button ("Profile menu") with the initials of the name from the
  gateway's `/oauth2/userinfo`. Its menu shows the name and links to its pages, among them
  `/settings`: a settings navigation beside one section per route, whose controls save on each change
  without a save button. Its source groups are `source_groups(id varchar, name)`, listed by
  `GET /api/source-groups` behind a Learn Language role. Its card types are the fixed enum
  `VOCABULARY`, `SPEECH`, `GRAMMAR` and `SIMPLE`, which no endpoint lists.
- Film Tracker's header has a "Main" navigation with "Films" and "Extension keys", the latter a page at
  `/extension-keys`. The gateway answers `/oauth2/userinfo` for the web app too, and the UI tests'
  `signIn` already stands in for it with the name "Test User".

## Goals / Non-Goals

**Goals:**

- Keep the lemmas the score was computed from, so the CSV shows exactly what was scored.
- Ask Learn Language for what it knows without coupling to its tables, and without exposing anything
  publicly.
- Keep the film list working when Learn Language is down or not yet deployed.
- Let the owner choose which Learn Language source groups and card type count, in the web app, the way
  Learn Language's own settings work.

**Non-Goals:**

- Sorting or filtering by the known share.
- Showing which words are unknown, or creating Learn Language cards from Film Tracker.
- Caching Learn Language's answer. It is one small request per list load.
- Re-scoring films whose score was cleared. The backfill writes lemmas only.
- A film details page inside the app. The links go to RTL+.
- Settings per user. Film Tracker has one owner, so the settings are global.
- Other settings sections, or moving "Films" into the profile menu.

## Decisions

### Store lemma counts per film, filtered as scoring filters them

New table, created by a forward-only migration:

```sql
CREATE TABLE film_lemmas (
    film_id uuid NOT NULL REFERENCES films(id) ON DELETE CASCADE,
    lemma text NOT NULL,
    occurrences int NOT NULL CHECK (occurrences > 0),
    PRIMARY KEY (film_id, lemma)
);
```

`language_level::score` already looks up each word's lemma and form ranks. It returns the counted
lemmas next to the `Coverage`. Only words with `rank(...)` `Some` are counted, and they are tallied per
lemma in a `BTreeMap<String, i32>`. That is the functional core, and the existing `ranked_coverage`
tests sit next to its `cargo test`. `store::save` deletes and inserts the film's rows in its
transaction, the same way it handles sentences.

*Alternative:* store every NLP lemma, names included. Rejected: names would show up as unknown words
and pull the share down. The CSV would also no longer match what the level was scored from.

*Alternative:* re-run the NLP service on the stored sentences on demand. Rejected: the NLP call takes
seconds, and it would happen on every list load.

### CSV served by the API, sorted by PostgreSQL with an ICU collation

`GET /api/films/{id}/words.csv` (behind `ReadFilms`) answers `text/csv; charset=utf-8` with
`Content-Disposition: attachment; filename="words.csv"; filename*=UTF-8''<percent-encoded title>.csv`.
The ASCII fallback covers clients without RFC 6266 support. The rows come from
`SELECT lemma, occurrences FROM film_lemmas WHERE film_id = $1 ORDER BY lemma COLLATE "und-x-icu"`,
so "ähnlich" sorts among the "a" words, not after "z". Rows are written with the `csv` crate, which
quotes when needed, and lines end with `\n`. There is no BOM, so the file reads the same in any tool.
A missing film is a 404, and a film without lemmas gives the header alone.

The client uses a plain `<a href>`, without a `download` attribute. The `attachment` disposition makes
it a download named after the film, and the list stays open. The download goes through the browser
with the same sign-in as the poster, so no blob handling is needed. A `download` attribute would make
Chromium start the download outside Playwright's routes, so the UI tests' gateway stand-in could not
add the token.

*Alternative:* build the CSV in the browser from a JSON endpoint. Rejected: it would add an endpoint
and client code for the same result.

### Learn Language: an internal endpoint, a contract owned by Learn Language

Film Tracker calls
`GET {LEARN_LANGUAGE_URL}internal/known-lemmas?groupId=<group>&...&cardType=<type>`, with one `groupId`
per source group chosen in Settings, and expects:

```json
{ "lemmas": ["abfahren", "freuen", "haus", "sich freuen", "..."] }
```

The list holds the lowercase match keys of every `known_words.word` and of the word of every card of
the requested type in a source of the requested groups, whatever its readiness, as built by
`ContentTextService.matchingKeys`. Learn Language owns this normalization, because it owns its word
formats. Film Tracker compares its stored lemmas with the keys exactly. Both parameters are required,
and Learn Language answers 400 without them or for an unknown card type.

For the Settings page, Film Tracker also calls `GET {LEARN_LANGUAGE_URL}internal/word-sources`, a
second internal endpoint in the same controller, and expects:

```json
{
  "sourceGroups": [{ "id": "german", "name": "German" }],
  "cardTypes": ["VOCABULARY", "SPEECH", "GRAMMAR", "SIMPLE"]
}
```

The groups are sorted by name, and the card types are the enum's names in declaration order, as
`known-lemmas` takes them. Learn Language owns both lists, so a new group or card type shows up in
Film Tracker's Settings without a Film Tracker change. Film Tracker shows a card type with only its
first letter capitalized ("Vocabulary").

*Alternative:* Film Tracker calls `GET /api/source-groups`. Rejected: it needs a Learn Language token,
and the card types would still be hard-coded in Film Tracker.

### Which cards count is the owner's setting, chosen in Settings

The source groups and the card type are stored in Film Tracker and chosen by the owner in Settings.
A forward-only migration adds a single-row table:

```sql
CREATE TABLE learn_language_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    source_group_ids text[] NOT NULL,
    card_type text NOT NULL
);
```

Without a row, no group is chosen and the card type is `VOCABULARY`, the only type whose cards hold
single words. Learn Language's production data on 2026-12-22 has one group, `german`, holding the seven
German sources with 765 vocabulary, 65 grammar and 300 speech cards. The CKAD, VIM and Spring Boot
sources have 62 vocabulary cards and no group, and must not count. So after the first deploy the owner
ticks "German" and keeps "Vocabulary". `known_words` belong to no source and always count, but Learn
Language requires a group, so with no group chosen Film Tracker does not ask and counts nothing.

The settings API, behind `ReadFilms`:

- `GET /api/settings/learn-language` answers `{"sourceGroupIds": ["german"], "cardType": "VOCABULARY"}`,
  or the defaults `{"sourceGroupIds": [], "cardType": "VOCABULARY"}` without a row.
- `PUT /api/settings/learn-language` takes the same body, upserts the row and answers 204. An empty
  group id or a blank card type is a 400 (`try_from` validation at the Serde boundary). The ids are not
  checked against Learn Language, so a Learn Language outage cannot block saving.
- `GET /api/learn-language/word-sources` passes on Learn Language's `word-sources` body, or answers 503
  when Learn Language fails or does not answer within the client's 2 s.

The settings only change how the owner's own film list is counted, so the role that reads the list
also sets them; a new app role would need a platform app registration change for no gain.

*Alternative:* required deploy settings, `LEARN_LANGUAGE_SOURCE_GROUPS` and `LEARN_LANGUAGE_CARD_TYPE`,
set in `scripts/deploy.sh`. Rejected by the owner: the choice belongs in the web app's Settings, like
Learn Language's own settings, not in a redeploy.

*Alternative:* let Learn Language decide which cards count. Rejected by the owner: what makes sense
depends on the words Film Tracker compares, and a new Learn Language group should not change Film
Tracker's numbers unannounced.

### Internal path: outside the routed `/api` prefix, on the same port

This is the pattern Film Tracker already uses. Its server nests the public routes under `/api`
(`server/src/lib.rs`) and serves `/healthz` at the root of the same port, and the `rust_app` route
forwards only `basePath=/api`. So `/healthz` is reachable only inside the cluster.

Learn Language's HTTPRoute matches `PathPrefix /api` on its host and forwards to port 8080 without
rewriting the path. The static client is served on `/` by its own route, which does not reach the
server. So the server can answer paths outside `/api` on 8080, and they are reachable only inside the
cluster:

- **Today `/api` is the servlet context path**, so nothing can live outside it. The `spring_app` chart
  sets `SERVER_SERVLET_CONTEXT_PATH` from `basePath` (which also feeds the route), and that environment
  variable overrides `application.yml`. The chart also runs actuator on a separate management port
  8082, which is published on the Service and used by the probes.
- **Chart (`k8s-helm-charts`, `spring_app`), breaking**: the chart drops `basePath` and the route
  always forwards `PathPrefix /api`, which every app using the chart sets today (expense-tracker,
  library-app, postgres-azure-backup, skeleton-app, training-log-pro, learn-language). It no longer
  sets `SERVER_SERVLET_CONTEXT_PATH`. It also drops the actuator port: no `springActuatorPort`, no
  `actuator` container or Service port and no `SPRING_ACTUATOR_PORT`. The probes call
  `/actuator/health/liveness` and `/actuator/health/readiness` on the `http` port 8080. Those paths sit
  outside `/api`, so they stay private. The release notes and README describe the migration. Every
  other app migrates through the issue raised in its repository.
- **Learn Language**: drops `server.servlet.context-path` and `management.server.port`, so actuator
  is served on 8080 at `/actuator`. Its controllers keep their URLs through
  `PathMatchConfigurer.addPathPrefix("/api", ...)` on the controller package. The security matchers
  and `MutationOriginFilter`, which use paths relative to the context path, get the `/api` prefix.
  Public URLs stay the same, so the client, the KOReader plugin and the end-to-end tests are untouched.
  A new controller outside that package serves `GET /internal/known-lemmas` and
  `GET /internal/word-sources`, with no `/api` prefix.
- **Film Tracker's deploy** sets
  `LEARN_LANGUAGE_URL=http://learn-language-server.learn-language.svc.cluster.local:8080/`, a required
  setting read from the environment in every environment, like `NLP_URL`.

The internal path has no public URL and needs no token, the same trust model as Film Tracker's NLP
service. Until the endpoint is deployed, Film Tracker shows "Known words unavailable".

*Alternative:* a second listener on its own port, published by the chart. Rejected: it works, but it
needs a second Tomcat connector, a filter to keep the ports apart, and a new chart port. The path
split needs none of these.

*Alternative:* a custom actuator endpoint. Rejected: actuator is for operating the app (health,
metrics), not for serving its data.

*Alternative:* keep `basePath` and the management port, and add an opt-out `contextPath` value.
Rejected by the owner: with `/api` fixed by convention and actuator outside it, both settings only add
configuration.

*Alternative:* a cross-schema `GRANT SELECT` and a direct query. Rejected by the owner. It would also
make Film Tracker depend on Learn Language's table layout and card JSON.

*Alternative:* a new controller on the public port, hidden behind auth. Rejected: it would be reachable
from the internet, and Film Tracker would need a token for it.

### Known counts computed in the list query

The list handler first reads the settings with a pooled connection and returns it. With at least one
group chosen, it asks Learn Language, with a 2 s timeout, through a small `LearnLanguage` client built
like `Nlp`, sending one `groupId` per chosen group and the chosen `cardType`. The result is
`Option<Vec<String>>`, and a failure is logged with `warn!` and becomes `None`; no group chosen is
`None` too, without a call. That value is bound into `LIST_SQL` as `$7::text[]`:

```sql
(SELECT count(*) FROM film_lemmas fl WHERE fl.film_id = f.id)::int AS word_count,
CASE WHEN $7::text[] IS NULL THEN NULL
     ELSE (SELECT count(*) FROM film_lemmas fl
           WHERE fl.film_id = f.id AND fl.lemma = ANY($7))::int END AS known_word_count
```

In Rust, `wordCount: 0` becomes `null` (no lemmas), and `knownWordCount` is then `null` too. The API
returns `rtlUrl`, `wordCount` and `knownWordCount`. The client computes the percentage as
`Math.floor(known * 100 / total)`.

Learn Language is called between the settings read and the checkout for the list, so a slow Learn
Language does not hold a pooled connection. The client tells "not set up" from "unavailable" through
the settings it already loads for the Settings link, so the list response needs no extra field.

*Alternative:* compute the counts in Rust after loading the lemmas. Rejected: it would load every
film's lemmas on each list load, where the query only returns two numbers.

### Detail URL derived on the server from the stored player URL

The list maps `rtl_url` to `rtlUrl` with a pure function, `detail_url`, in `films/store.rs`. It cuts the
path after the last `-p_<digits>` segment and drops any query. An address without that segment is
returned unchanged. This covers every film already captured, with no migration and no extension
change. `cargo test` covers a player URL, a URL that is already a detail page, and one without a
program segment.

*Alternative:* have the extension send `programUrl` and store it in a new column. Rejected: it would
need a migration, an extension release and a backfill for the films already captured, while the stored
URL already holds the answer.

### "Known words" column and links

- A "Known words" column after "Language level". It holds a `role="meter"` bar (`aria-valuemin` 0,
  `aria-valuemax` 100, `aria-valuenow` the percentage, `aria-label` "Known words"), drawn with theme
  tokens (`bg-muted` track, `bg-primary` fill). It is not shadcn's Progress, because `progressbar`
  means a task in progress. Under the bar are "62% known" and "1,245 of 2,000 words" in
  `text-muted-foreground`, and below them the "Download words" link (Hugeicons `Download04Icon`). The
  link's accessible name is "Download words", and tests find it within the film's row. Until that
  column ships, the link sits alone in a "Words" column after "Language level", which the "Known
  words" column then replaces.
- While the settings hold no group, an entry with lemmas shows "Choose Learn Language source groups in
  Settings", a link to `/settings/learn-language`, in place of the bar. With groups chosen and
  `knownWordCount` `null`, it shows "Known words unavailable".
- The poster and the title become `<a href={rtlUrl} target="_blank" rel="noopener noreferrer">`. The
  poster link's name comes from the image alt, the film title, plus a visually hidden "(opens RTL+ in a
  new tab)". The title link gets the same hidden text. The "No poster" placeholder is linked the same
  way.

### Profile menu and Settings page, modelled on Learn Language

- The header's right end gets a round avatar button with `aria-label="Profile menu"` showing the
  initials of the name in `/oauth2/userinfo` (`additionalClaims.name`), split on whitespace, first
  letters, upper-cased, as Learn Language computes them. Without a name it shows Hugeicons
  `UserIcon`. The profile is a TanStack Query over that address.
- Activating it opens a shadcn `DropdownMenu`: a label with the full name, then a "Settings" item
  linking to `/settings`. The header's "Main" navigation keeps only "Films".
- `/settings` shows a `<nav aria-label="Settings navigation">` with "Learn Language"
  (`/settings/learn-language`) and "Extension keys" (`/settings/extension-keys`) beside the shown
  section, each section with its own `h1`. `/settings` and `/extension-keys` replace the history entry
  with their section's address, so the extension keys' old address keeps working. The existing
  `ExtensionKeysPage` becomes that section unchanged. The app's own path-based routing gets the
  `/settings/<section>` paths; no router library is added.
- The "Learn Language" section loads the settings and the word sources in parallel. It shows a
  fieldset "Source groups" with one shadcn `Checkbox` per group, labelled by name, and a "Card type"
  native select. Each change sends the whole settings with a TanStack Query mutation that updates the
  cached settings optimistically and rolls them back on error, showing an `Alert` "Your change was not
  saved. Try again.". When the word sources fail, the section shows only an `Alert` "Learn Language
  cannot be reached". A saved group Learn Language no longer lists is not shown and is dropped by the
  next change.

*Alternative:* a Settings dialog. Rejected by the owner: Learn Language uses a page with sections, and
the extension keys need a page.

### Test pod: a mock Learn Language

A new `test/mock_learn_language` container (Node, like `mock_tmdb`) serves
`GET /internal/known-lemmas` and records the query string of the last request. It also serves
`GET /internal/word-sources` with the fixed groups "German" (`german`) and "Swiss German" (`swiss`)
and the four card types. Its control endpoints
are `POST /lemmas` (set the list), `POST /mode` (`failing`), `GET /last-query` and `POST /reset` (empty
list, normal mode, no query); in `failing` mode both endpoints answer 500. `test/learn-language.ts`
wraps them, and `resetState` calls the reset. `test/db.ts` gains `setLearnLanguageSettings({
sourceGroupIds, cardType })`, and `resetState` empties the settings table with the others. A test that
chooses both groups sees each sent as its own `groupId`. A failed save is tested by pausing the `db`
container while the owner ticks a group, so the server's own `PUT` fails.
`FilmFixture` gains `lemmas?: Record<string, number>`, inserted into `film_tracker.film_lemmas`. The
capture tests check what a real capture stores through the NLP container already in the pod.

### Backfill of earlier films: a one-off operation, no committed code

After the migration and the capture change are deployed, the agent runs a throwaway script with the
owner's go-ahead. The script:

1. Connects to production PostgreSQL as `film_tracker` through `~/p07/scripts/postgres_shell.sh`'s port
   forward, and to the NLP service with `kubectl port-forward svc/film-tracker-nlp`.
2. For each film without `film_lemmas` rows, sends its stored sentence texts as cues to `/sentences`.
3. Loads the returned `(lemma, form)` pairs into a temp table. It inserts the lemmas counted by the same
   rule as the capture: the lemma is in `word_frequencies` or the form is in `word_forms`. The counts
   are grouped per lemma, and `ON CONFLICT DO NOTHING` makes a rerun harmless.

The script is not committed. Its checkbox's pull request only ticks the box and records the films
backfilled.

*Alternative:* backfill at API startup. Rejected by the owner. It would also put a one-off NLP
dependency in the startup path.

## Risks / Trade-offs

- [Backfilled lemmas can differ slightly from a capture's, because sentences are re-split as single
  cues] → Sentences are already whole, so the NLP finds the same tokens. A re-capture replaces the
  backfilled rows anyway.
- [Learn Language's endpoint is not built yet] → Film Tracker degrades to "Known words unavailable".
  The cross-repo change is called out in the proposal's Impact.
- [The `und-x-icu` collation must exist] → It ships with PostgreSQL builds that have ICU, which includes
  the official images used in the test pod and in production. The collation is checked by the
  "Sorted word list" test.
- [A match by exact key misses a lemma spaCy gets wrong, for example "gegangen" kept as is] → The CSV
  makes such cases visible. Changing the matching rule is left for later.

## Migration Plan

1. Deploy the migration and the capture change. New captures store lemmas.
2. Run the backfill against production and report the films backfilled.
3. Release the breaking `spring_app` chart (task 3.1), then deploy Learn Language with its internal
   endpoints (tasks 3.2 and 3.3).
4. Deploy Film Tracker's list changes with `LEARN_LANGUAGE_URL` set. If Learn Language is down, the known words
   read "unavailable".
5. Once the Settings section ships, the owner ticks "German" and keeps "Vocabulary" in production.

Rollback: the migrations only add tables, so an earlier server image ignores them.

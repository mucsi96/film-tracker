# Proposal

## Why

"der" and "ein" are in every film and are nothing to learn, yet they fill the top of "Words to learn" and the downloaded
unknown words, and they shift each film's known share. This change delivers roadmap item F01 of
`openspec/roadmaps/exclude-articles.md`, the only item, and with it the whole goal: German articles are left out of a
film's words by default.

## What Changes

- The dictionary forms "der" (der, die, das, dem, den, des) and "ein" (ein, eine, einen, einem, einer, eines) no longer
  appear under "Words to learn" or in a film's downloaded unknown words.
- They count neither as known nor as unknown in a film's known share: on the film's card and details, in the sorts "Most
  known" and "Least known", and on the extension's badges. Known percentages of films shift once.
- They are left out completely, also where they are a pronoun ("Das ist gut") or the number one, because both are stored
  under the same dictionary form.
- This holds at once for films already captured. They are not captured again, and nothing is sent to OpenAI again.
- All other words, such as "kein", "dieser" and "mein", still count.

Not included: a setting to turn this on or off, an editable list of excluded words, and leaving out any other kind of word.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `film-words`: articles are left out of a film's words, also for films captured earlier; the known share and the unknown
  words download leave them out.
- `word-recommendations`: articles are not recommended and take none of the 50 places.
- `film-catalog`: the word counts of the film list leave articles out.
- `film-badges`: the word counts the extension gets leave articles out.

## Impact

- **Server**: the three queries in `server/src/films/store.rs` that read `film_lemmas`. No change to the shape of any API
  answer, no migration, no new dependency.
- **Web app and extension**: no code change; they show the server's numbers and words.
- **OpenAI and captures**: unchanged. The prompt and what a capture stores stay as they are.
- **README**: a sentence in "How a film's words are counted".

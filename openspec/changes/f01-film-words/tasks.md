# Tasks

## 1. Leave out articles

- [ ] 1.1 Leave the lemmas "der" and "ein" out of the three queries on `film_lemmas` in `server/src/films/store.rs`
  (`LIST_SQL`, `unknown_words`, `recommended_words`), with one constant as in design.md. Test-first, verify with a test per
  new scenario, in the files design.md names: UI tests for "Articles are not among the words to learn", "Articles are not
  in the downloaded unknown words", "Known articles do not raise the known share", "Unknown articles do not lower the known
  share", "Sorting by known share ignores articles", "Badge on RTL+ ignores articles", "Film stored with articles" and
  "Only articles", and API tests for "Newly captured film" and "Articles do not take a place". The existing tests still
  pass unedited. Say in the README's "How a film's words are counted" that "der" and "ein" are left out, also as pronouns
  and numbers.

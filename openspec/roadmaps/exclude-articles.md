# Roadmap: leave German articles out of a film's words

Each item becomes one OpenSpec change (`<id>-<capability>`, lowercase, `/` replaced by `-`).
The factory delivers them top to bottom.

Status: `[ ]` todo · `[~]` in progress · `[x]` archived · `[-]` skipped (reason given)

- [ ] **F01 `film-words` (extend)** - Leave out articles: the owner never sees "der" or "ein" among a film's words, and neither counts in its known share.
  - Scope: the dictionary forms "der" and "ein" are left out completely, also where they are a pronoun or a number. They are missing from "Words to learn" and from the downloaded unknown words, and count neither as known nor as unknown wherever the known share or the word counts appear (film list, film details, sorting by known share, extension badge). This holds for new captures and for films already captured, without capturing them again or sending their subtitles to OpenAI again. All other words, such as "kein", "dieser" and "mein", still count. Nothing is left to later items: no setting, no editable list and no other kind of word.
  - Notes: depends on no other item. Every form is already stored as the lemma "der" or "ein" in `film_lemmas`, which all of these views read. The `film-words` spec has scenarios that count "der" and "ein" and says that words are chosen "without a word list", so the plan has to modify those; it also checks `word-recommendations`, `film-catalog` and `film-badges` for statements that change. No open questions.

# Film Tracker

Film Tracker helps me learn German by watching films on RTL+.

While a film plays on RTL+, a Chrome extension captures it with one click: its metadata, its poster
and all of its German subtitles. The subtitles are stored as German sentences with their timings, split by spaCy's German model so
that abbreviations like "Dr." or "z. B." don't break a sentence. The goal is to find out,
from the words in those sentences, how hard a film is for my German, so that I can pick films that
match my level and learn the words I don't know yet.

A web app lists the captured films with their poster, genres and main cast (looked up on TMDB), with
search and a genre filter.

Scope: RTL+ only, German subtitles only, films only (no series).

## Status

The first story, capturing films and listing them, is planned in
[`openspec/changes/add-film-capture-dashboard`](openspec/changes/add-film-capture-dashboard).
Extracting the words of a film and rating its difficulty come in later stories.

Contributor guidance is in [`AGENTS.md`](AGENTS.md).

# Film Tracker

Film Tracker helps me learn German by watching films on RTL+.

While a film plays on RTL+, a browser extension captures it with one click: its details, its poster
and all of its German subtitles. The goal is to find out, from the words in a film's subtitles, how
hard the film is for my German, so that I can pick films that match my level and learn the words I
don't know yet.

A web app lists the captured films, with search and filters. Each film is "Not watched", "Watching" or
"Watched", which I set in its details. The films I am watching come first, and those I have watched are
hidden unless I ask for them with the "Status" filter. Its "Words to learn" page shows the 50 words I
don't know yet that occur most often across all captured films.

Scope: RTL+ only, German subtitles only, films only (no series).

## The browser extension

The extension is not in the Chrome Web Store. Every change to `extension/` that reaches `main`
publishes a GitHub release tagged `extension-<N>` with `film-tracker-extension.zip` attached.

### Install

1. Open the [releases](https://github.com/mucsi96/film-tracker/releases), find the latest
   `extension-<N>` release and download `film-tracker-extension.zip`.
2. Unzip it into a folder you keep, such as `Documents\Film Tracker extension`. Chrome loads the
   extension from that folder every time it starts, so don't delete or move it.
3. Open `chrome://extensions` by pasting it into the address bar (Chrome does not open it from a
   link), and turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json` in it).
5. Pin Film Tracker from the puzzle-piece menu in the toolbar, so its button is always visible.

### Configure

1. Open Film Tracker in Chrome and sign in. Open the profile menu (your initials at the top right),
   choose **Settings**, then **Extension keys**.
2. Enter a name for this browser, such as "Windows Chrome", and click **Create key**. Click **Copy**
   and keep the dialog open: the key is shown only once.
3. Open the extension's options: right-click its toolbar button and choose **Options**.
4. Enter the **API address**, the address you open Film Tracker at (`https://` only), paste the key
   into **Extension key**, and click **Save**.
5. Chrome asks to let the extension read and change data on that site. Allow it: this is how the
   extension sends captures to Film Tracker. The page then says **Saved.**

The key is kept only in the extension's local storage and is sent only to that address. If it is
lost or leaks, revoke it under **Settings** > **Extension keys** and configure a new one.

### Capture a film

1. Start the film on RTL+. You don't have to turn on subtitles or watch to the end: the extension
   finds all German subtitles through the film's stream as soon as it plays. If it says it could not
   find the film's stream, reload the page, start the film again and retry.
2. Click the Film Tracker button in the toolbar. A message at the top of the page shows the
   progress, one minute of subtitles at a time, and then the result, such as
   "Saved “…” with 1234 sentences."
3. The film appears in Film Tracker's list. Capturing the same film again replaces it.

Series episodes are refused, and so is a video whose page doesn't say it is a film or a film without
German subtitles.

### See which films are saved

On RTL+ pages, every film saved in Film Tracker has a green badge in the top right corner of its image:
on posters, on wide cards such as "continue watching", in the "Top 10" and on the large header of its
own page. The badge shows how many of the film's words you know, such as "62%", the same number as in
Film Tracker. It says "Saved" when that number is not available: Learn Language is not set up or does
not answer, or the film has no words. A film you marked as watched in Film Tracker has a grey "Watched"
badge before it, and one you are watching a yellow "Watching" badge.

A film without a badge is not saved. If no film has one, the extension may have no valid key or cannot
reach Film Tracker: RTL+ then shows no message, but capturing a film tells you why. A film you capture gets
its badge at once in that tab. Films captured in another tab, and a status you set or words you learned
since a page was loaded, show up when you reload it.

### Update

Download the zip of the newer `extension-<N>` release, replace the contents of the folder with it,
and click the reload button on the Film Tracker card in `chrome://extensions` (paste it into the
address bar). The API address and the key are kept. The card shows the installed release as its
version: `extension-<N>` is version `<N>`. A build that was not released, such as one made locally,
is version `0`.

## How a film's words are counted

When a film is captured, the API sends the sentences of its subtitles to
[OpenAI](https://openai.com), whose GPT-6.2 Sol model answers with each word's dictionary form, so that
"hast" counts as "haben". The API then counts the words. Only the numbered sentences and a fixed prompt
are sent, with the instruction not to store them: not the film's title or address, and nothing about you.
A film costs about $0.20 to $0.35. If OpenAI fails or takes longer than 20 seconds, the capture fails,
nothing is saved, and you can capture the film again.

The articles "der" and "ein", in all their forms, are left out of a film's words: they are neither listed
nor counted in its known share, also where they are a pronoun ("Das ist gut") or the number one.

The tests in CI use a mock of OpenAI. One Rust test asks the real model for the words of the example
sentences in the specs. Run it before changing the prompt (`server/src/lemma-prompt.txt`) or the model.
It needs an OpenAI API key and costs a few cents:

```bash
cd server
OPENAI_API_KEY=... cargo test the_model_gives_the_words_of_the_spec -- --ignored
```

## License

Film Tracker is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). It is meant only
for personal, non-commercial learning, with your own RTL+ subscription. Film Tracker is not affiliated
with or endorsed by RTL+, and using RTL+ stays subject to RTL+'s own terms of use.

# Design

## Context

The extension holds only `activeTab` and `scripting`. A toolbar click injects `collector.js` into the
RTL+ tab's main world, and the collector picks the stream manifest with
`manifestUrl(performance.getEntriesByType("resource"))`, the last `.mpd` address in the page's
resource timing buffer. See proposal.md (Why) for how that picks another film's manifest. Code that
runs only on the click cannot see what the page loaded earlier except through that buffer, so a fix
needs code in the page from its start. The owner chose a permanent host permission for `plus.rtl.de`
for this, so that moving between films inside RTL+ keeps working without a reload.

The mock RTL+ serves the same subtitles for every film and has no in-app navigation, so the e2e suite
could not catch this.

## Goals / Non-Goals

**Goals:**

- Every manifest an RTL+ page loads is seen, however many resources the page loaded before it.
- A capture uses a manifest seen while the current film's player page was open, or none.

**Non-Goals:**

- Asking RTL+ for a film's manifest ourselves (its playout API is undocumented and would need tokens).
- Checking on the server that a capture's subtitles fit its film. Recapturing fixes bad data, and the
  server cannot tell which film subtitles belong to.
- Repairing the films already saved with wrong subtitles; the owner recaptures them.

## Decisions

### A watcher in the page's main world from document start

`manifest.json` declares a content script for `https://plus.rtl.de/*` with `run_at: "document_start"`
and `world: "MAIN"` (supported since Chrome 111; the extension requires 126). It runs one bundle,
`watcher.js`, built by `build.mjs` like the collector, as a classic script.

It must be the main world because the collector, injected there, reads what the watcher noted. Both
are in the page's main world, so a page global carries the notes:
`globalThis.filmTrackerManifests`, a `Map` from program id to the address of the latest manifest seen
for it. The page can read and overwrite it. That is acceptable: the page already decides what the
collector fetches, and a broken entry only yields a refused or failed capture.

Alternative: an isolated-world content script that passes the notes by messaging. It is more code for
no gain, since the collector has to run in the main world anyway to fetch with the page's session.

### Watching with a `PerformanceObserver`, not by wrapping `fetch`

The watcher observes `resource` entries (`buffered: true`, so entries from before it subscribed count
too). Observers get every entry even after the resource timing buffer is full, which is where the old
approach lost the second film. For each entry whose path ends in `.mpd` (the test `manifestUrl` uses
today), it notes the address under the program id that `parsePlayerUrl(location.href)` gives at that
moment, and ignores the entry when the page is not a player page.

Alternative: wrapping `fetch` and `XMLHttpRequest`. It catches the request earlier, but changes
behaviour the player relies on and depends on how the player makes its requests. The observer only
watches.

### The collector uses the current film's note or refuses

`collectFilm` looks up the current program id in `filmTrackerManifests`. With no entry, which also
covers a page opened before the extension was installed or updated, it returns the existing "could not
find the film's stream. Start the film and try again; if it is already playing, reload the page first."
error and fetches nothing. There is no fallback to the resource timing list. `manifestUrl` and its unit
test are removed. The lookup is a `Map.get`, so per the testing skill it gets no unit test of its own;
the e2e tests cover it.

### The mock RTL+ plays like the real player and navigates inside the app

- Each mock film can have its own subtitles. A new film, reached from "Der Wintergarten", gets cues
  that no other film has.
- After loading its manifest, the mock player fetches more than 250 small media segments, as a playing
  film does, so the resource timing buffer is full in every capture test. It sets "Wiedergabe läuft"
  only after that, so `play` in the tests waits for it.
- The player page has a link to the new film that navigates inside the app: `history.pushState` to the
  other player address, then replaces the JSON-LD, the heading and the playback text, and starts that
  film (loads its manifest and segments), unless the film is set not to start.

A UI test plays "Der Wintergarten", follows the link, captures, and checks that the stored sentences
are the new film's. A second follows the link to a film that does not start and checks the refusal
and that no segment was fetched.

## Risks / Trade-offs

- [Chrome shows a new permission warning ("read and change your data on plus.rtl.de") and disables the
  updated extension until the owner accepts it] → The owner chose this; the release notes say so.
- [Tabs opened before the update have no watcher] → The capture refuses with the message that asks to
  reload, so nothing wrong is saved.
- [An observer entry arrives after the response ends, so a manifest of the previous film finishing
  after an in-app navigation would be noted under the new film] → The player loads a film's manifest
  when that film starts, after the address has changed. The note keeps the latest manifest per film,
  so the new film's own manifest replaces it when it loads.
- [RTL+ could load the manifest from a worker, which a document's observer does not see] → It loads it
  from the document today; the current approach depends on that too. The capture would then refuse
  rather than use a wrong manifest.

## Migration Plan

Release the extension as usual. After updating, the owner accepts the new permission, reloads open
RTL+ tabs, and captures "Christmas Love Letter - Ein Liebesbrief zu Weihnachten" and "Pumuckl und das
große Missverständnis" again, which replaces their sentences and scores. Rollback is installing the
previous extension release.

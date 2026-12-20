# Proposal

## Why

A capture can save another film's subtitles. In production, "Christmas Love Letter" and "Pumuckl und
das große Missverständnis" were saved with the 1,506 sentences of "The Royal Nanny", captured minutes
earlier in the same tab, so all three show the same language level. The extension takes the latest
stream manifest from the page's resource timing list. That list survives RTL+'s in-app navigation,
and once it holds 250 entries, which a playing film reaches quickly, the browser stops adding to it.
So a film reached without a page reload never shows its own manifest there.

## What Changes

- The extension watches the stream manifests an RTL+ page loads, from the moment the page starts, and
  notes for each one the film page it loaded on. Its watcher does not depend on the resource timing
  buffer, so a full buffer no longer hides a manifest.
- A capture uses only a manifest loaded while the current film's player page was open, so moving
  between films inside RTL+ captures the right subtitles without reloading.
- When no manifest of the current film was seen (the film was not started, or the page was opened
  before the extension was installed or updated), the capture saves nothing and asks the owner to start
  the film, reloading the page first if it is already playing. It never falls back to another film's
  manifest.
- The extension asks for permanent access to `https://plus.rtl.de/*` to run its watcher, so Chrome
  shows a new permission prompt when it updates. It still reads nothing outside RTL+.
- The mock RTL+ in the test pod gets films with their own subtitles and in-app navigation between
  them, so the e2e suite covers capturing several films in one tab.

Films already saved with wrong subtitles are fixed by capturing them again after this ships, which
replaces their sentences and score. There is no data migration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `film-capture`: a new requirement, "Subtitles are those of the film on the player page": the cues are
  those of the film on the player page when the capture is triggered, also after moving to it inside
  RTL+, and a capture without that film's stream refuses instead of using another one.

## Impact

- `extension/`: a new watcher script run on `plus.rtl.de` from document start in the page's main
  world, `manifest.json` (`content_scripts`), `build.mjs` (one more bundle), `collector.ts` and `rtl.ts`
  (choosing the manifest; `manifestUrl` from the resource timing list goes away).
- `test/mock_rtl/server.ts`: per-film subtitles and in-app navigation on the player page;
  `test/tests/film-capture.ui.test.ts`: a test capturing two films in one tab.
- No server, client, API or database change.

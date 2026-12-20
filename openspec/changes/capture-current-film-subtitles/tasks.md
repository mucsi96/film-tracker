# Tasks

## 1. Capture the subtitles of the film on the player page

- [x] 1.1 Watch stream manifests from page start and capture only the current film's. Test first: in
  `test/mock_rtl/server.ts`, give a new film its own cues, make the mock player fetch more than 250
  media segments before it shows "Wiedergabe läuft", and add an in-app link from "Der Wintergarten" to
  that film (`history.pushState`, new JSON-LD, heading and playback). In
  `test/tests/film-capture.ui.test.ts`, add "captures the film reached inside RTL+, not the one played
  before it" (stored sentences are the new film's) and "asks to start a film reached inside RTL+ that has
  not started" (refusal message, no segment requests, nothing saved); confirm the first fails. Then add
  `extension/src/capture/watcher.ts` (a `PerformanceObserver` on `resource` entries, `buffered: true`,
  noting `.mpd` addresses per program id in `globalThis.filmTrackerManifests`), its bundle in
  `build.mjs`, the `content_scripts` entry in `manifest.json` (`https://plus.rtl.de/*`,
  `document_start`, `MAIN`), and make `collector.ts` read the current program's note or refuse with the
  existing message. Remove `manifestUrl` and its unit test. Verify with `npm run typecheck` and
  `npm test` in `extension/`, and the full e2e suite against the test pod.

## Workflow follow-up

- After release: accept the extension's new permission, reload open RTL+ tabs, and capture
  "Christmas Love Letter - Ein Liebesbrief zu Weihnachten" and "Pumuckl und das große
  Missverständnis" again; check that the three films no longer share sentences and scores.
- Archive the change after the step's pull request is merged.

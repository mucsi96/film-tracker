# Tasks

## 1. Right posters

- [ ] 1.1 Fetch the program page with `cache: "no-store"` (design: The program page is fetched with `cache: "no-store"`; The regression test uses Chromium's real cache). First write the failing test with its route-free fixture, and let the mock RTL+ send `cache-control: max-age=600` and `vary: Accept-Encoding` with program pages. Say in the pull request that films with the logo are repaired by capturing them again. Verify that these pass:
  - extension UI test: "Program page opened shortly before the capture", which fails without the fix
  - the existing extension and unit tests
  - on real RTL+, signed in (by the owner, before merging): open https://plus.rtl.de/fifty-shades-of-grey-geheimes-verlangen-p_454 in a new tab, start the film, capture it, and see its key art in Film Tracker

## 2. Set a film to "Watching"

- [ ] 2.1 Set the status in the details (design: A `watching` column; `PUT` and `DELETE`; One "Status" select). Server: the migration, `schema.rs`, `watching` in the film list, both new requests, and `PUT /watched` ending "watching". Client: the "Status" select in place of the button. Give the `test/db.ts` film fixture `watching`, and update the tests that use the old buttons. Verify that these pass:
  - UI tests: "Marking a film", "Starting a film", "Finishing a film", "Watching a film again", "Undoing the mark", "Giving up a film" and "Marking fails", with the focus staying on the select
  - API tests: every scenario of "API marks films as being watched", "Request with an extension key is rejected" for all four requests, "Film being watched captured again" and "Film being watched in the response"
  - `cargo test` and both existing test suites
- [ ] 2.2 Show the yellow "Watching" badge on cards (design: The yellow badge). Verify with a UI test for "Badge on the card", tagged `@phone` and checking that the page does not scroll sideways, and with screenshots of the list and the details at 1400 px and 375 px.
- [ ] 2.3 Show the yellow "Watching" badge before the share on RTL+ (design: The yellow badge). Server: `watching` in `GET /api/extension/films`. Extension: the badge. Describe it in README. Verify that these pass, and check the badge on real RTL+ pages with a poster card, a "continue watching" card and a program page header:
  - UI tests in `film-badges.ui.test.ts`: both scenarios of "Films being watched carry a watching badge on RTL+"
  - API tests: "Film being watched", and "Counts for a saved film" with `watching: false`

## 3. Films being watched in the list

- [ ] 3.1 List films being watched first, with every sort (design: The client filters by status and puts films being watched first). Verify with UI tests for every scenario of "Films being watched come first".
- [ ] 3.2 Turn the "Watched" filter into "Status" with its five options and the new default (design: The client filters by status and puts films being watched first). Update README's description of the list. Verify that these UI tests pass in both Playwright projects:
  - every scenario of "Filter by status" and "List tells when only watched films match"
  - "Reload keeps the watched filter", "Link saved before the status filter", "Clearing the filters resets the watched filter" and "Film hidden by the watched filter"
  - at 375 px (`@phone`), the toolbar does not scroll sideways

## Workflow follow-up

- Archive the change after every step's pull request is merged.

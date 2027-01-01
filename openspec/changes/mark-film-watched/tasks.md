# Tasks

## 1. Mark films as watched

- [x] 1.1 Mark a film as watched and undo it in its details (design: One nullable `films.watched_at`; `PUT` and `DELETE`; The details wait for the saved state). Server: add the migration, regenerate `schema.rs`, add `watchedAt` to the film list response and add both requests. Client: the details show "Mark as watched", or "Watched on <date>" with "Mark as not watched", and an alert when saving fails. Give the `test/db.ts` film fixture a `watchedAt`. Verify that these pass:
  - UI tests: "Marking a film", "Date of a watched film", "Undoing the mark" and "Marking fails"
  - API tests: "Marked twice", "Undone twice", "Unknown film", "Request with an extension key is rejected", "Watched film captured again" and "Watched and unwatched films in the response"
  - `cargo test` and both existing test suites
- [ ] 1.2 Show "Watched" on the cards of watched films (design: Markup). Verify with a UI test for "Watched and unwatched cards", tagged `@phone` and checking that the page does not scroll sideways, and capture screenshots of the list and the details at 1400 px and 375 px.
- [ ] 1.3 Show the "Watched" badge before the share on RTL+ (design: The badge element holds both badges). Server: `GET /api/extension/films` gives `watched` for each film. Extension: the badges. Verify that these pass, and check the badges on real RTL+ pages with poster cards, a "continue watching" card and a program page header:
  - UI tests in `film-badges.ui.test.ts`: every scenario of "Watched films carry a watched badge on RTL+", and the existing test that a click on the badge opens the film
  - API tests: "Watched film", and "Counts for a saved film" with `watched: false`

## 2. Hide watched films

- [ ] 2.1 Add the "Watched" filter, defaulting to "Not watched", with its URL parameter and the "Only watched films match" state (design: The client applies the watched filter). "Clear filters" resets it, and the open film is looked up before the filter applies. Update the card test from 1.2 to choose "All films". Verify that these UI tests pass in both Playwright projects:
  - every scenario of "Filter by watched" and "List tells when only watched films match"
  - "Reload keeps the watched filter", "Clearing the filters resets the watched filter" and "Film hidden by the watched filter"
  - at 375 px (`@phone`), the toolbar with the new filter does not scroll sideways

## Workflow follow-up

- Archive the change after every step's pull request is merged.

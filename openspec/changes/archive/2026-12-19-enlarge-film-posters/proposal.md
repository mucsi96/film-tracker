# Proposal

## Why

In the film list, each poster is shown 96 px wide (about 96 × 50 px), so you can't make out what's in
it. A poster should help the owner recognize a film at a glance.

## What Changes

- Show every poster in the film list at twice its current size: 192 px wide instead of 96 px, with
  the same 1200 × 630 aspect ratio (about 192 × 101 px).
- The "No poster" placeholder grows to the same size, so rows stay aligned.
- No change to how posters are captured, stored or served. The stored key art is 1200 px wide, so it
  stays sharp at the larger size.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `film-catalog`: adds a requirement that each poster (or its placeholder) in the film list is shown
  192 px wide, large enough to recognize the film.

## Impact

- `client/src/films/FilmsPage.tsx`: the shared poster box size.
- `test/tests/films.ui.test.ts`: a UI test for the displayed size of the poster and the placeholder.
- No API, database, extension or deployment changes.

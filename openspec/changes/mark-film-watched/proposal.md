# Proposal

## Why

The film list shows every captured film alike, so the owner cannot tell which ones they have already
watched, and finished films crowd out those still ahead. The owner wants to mark a film as watched and
have it leave the list.

## What Changes

- A film's details get a "Mark as watched" button. Once marked, they show the date it was marked and a
  "Mark as not watched" button to undo it.
- The film list hides watched films by default. A new "Watched" filter offers "Not watched" (the default),
  "Watched" and "All films", and is kept in the page URL like the other filters.
- Cards of watched films carry a "Watched" mark, seen when the filter shows them.
- When only watched films match the other filters, the list says so and offers to show them.
- Capturing a film again keeps it watched.
- On RTL+, a watched film's image shows a "Watched" badge before its known-words percentage.
- "Words to learn" does not change: it still covers every captured film.

## Capabilities

### New Capabilities

- `watched-films`: the owner marks captured films as watched or not watched, and Film Tracker remembers
  when.

### Modified Capabilities

- `film-catalog`: the list hides watched films by default, gains the "Watched" filter and the mark on
  cards, and the details of a film hidden by that filter can still be open. Extension keys may also read
  whether a saved film is watched.
- `film-badges`: watched films get a "Watched" badge before the share, and the API tells the extension
  which films are watched.

## Impact

- Database: a new nullable column on `films`. Films captured so far start as not watched.
- API: the film list response gains the time a film was marked as watched. New requests mark a film as
  watched and undo it. The extension's list of saved films gains whether each is watched.
- Web app: the film list's toolbar, cards, empty states and details.
- Tests: `test/db.ts` film fixtures, UI and API tests.
- Extension: the badges. They need the new extension version to be installed.
- No new dependencies, configuration or extension permissions.

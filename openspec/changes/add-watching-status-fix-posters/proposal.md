# Proposal

## Why

Some captured films show the RTL+ logo in place of their poster. And the owner can only tell watched from
not watched films, so a film they have started gets lost among those they have not.

## What Changes

- **Posters**: a capture always gets the film's key art, also when the owner opened the film's RTL+ program
  page shortly before. Films that already have the logo are repaired by capturing them again, which keeps
  their status.
- **Status**: a film is "Not watched", "Watching" or "Watched". Its details offer one "Status" control, in
  place of the "Mark as watched" and "Mark as not watched" buttons.
- **Yellow "Watching" badge** on the film's card, and on its image on RTL+ before the known-words share.
- **Film list**: films being watched come first, whatever the sort. By default the list shows them and the
  films not watched.
- **Filter**: the "Watched" filter becomes "Status", with "Watching and not watched" (the default),
  "Watching", "Not watched", "Watched" and "All films".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `film-capture`: the poster is the key art whatever RTL+ pages the owner opened before.
- `watched-films`: a third status, "Watching", and one control that sets the status.
- `film-catalog`: the "Status" filter and its new default, films being watched first, and their badge on
  cards. Extension keys may also read whether a saved film is being watched.
- `film-badges`: the "Watching" badge, and the API tells the extension which films are being watched.

## Impact

- Extension: how the capture loads the program page, and the badges. Both need the new extension version to
  be installed.
- Database: a new column on `films`. No stored film changes.
- API: new requests mark a film as being watched and undo it. The film list and the extension's list of saved
  films gain whether each film is being watched. Nothing is removed.
- Web app: the film list's toolbar, order and cards, and the film details. Saved links keep working.
- Tests: UI, extension and API tests, and the mock RTL+. README.
- No new dependencies, configuration or extension permissions.

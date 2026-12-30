# Spec Delta

## MODIFIED Requirements

### Requirement: Film list API returns the RTL+ detail URL and word counts

The film list response SHALL give each film its RTL+ detail page URL, its number of distinct stored lemmas, and how
many of them are known. The known count SHALL be empty when Learn Language cannot be reached or no
source group is chosen in Settings. Both counts SHALL be empty for a film without lemmas. Learn
Language failing SHALL NOT fail the list. The articles that `film-words` leaves out SHALL be in neither count.

#### Scenario: Counts in the list response

- **GIVEN** a film captured from "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002"
  with 4 distinct lemmas, of which Learn Language knows 3
- **WHEN** the film list is requested
- **THEN** the film's entry carries the RTL+ URL "https://plus.rtl.de/video-tv/filme/dune-p_1001", the
  word count 4 and the known word count 3

#### Scenario: Learn Language fails

- **GIVEN** Learn Language answers with a server error
- **WHEN** the film list is requested
- **THEN** the list is returned
- **AND** each film with lemmas carries its word count and an empty known word count

#### Scenario: No source group chosen

- **GIVEN** no source group is chosen in Settings
- **WHEN** the film list is requested
- **THEN** each film with lemmas carries its word count and an empty known word count

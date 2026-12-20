## ADDED Requirements

### Requirement: Posters are large enough to recognize

The film list SHALL show each film's poster 192 px wide, keeping the poster's 1200 × 630 aspect ratio,
so that the owner can see what is on it. The placeholder for a film without a poster SHALL take the
same size.

#### Scenario: Poster is shown at the larger size

- **GIVEN** a captured film with a poster
- **WHEN** the owner opens the web app
- **THEN** the film's poster is shown 192 px wide and about 101 px high

#### Scenario: Placeholder matches the poster size

- **GIVEN** a captured film without a poster
- **WHEN** the owner opens the web app
- **THEN** the "No poster" placeholder is shown 192 px wide and about 101 px high

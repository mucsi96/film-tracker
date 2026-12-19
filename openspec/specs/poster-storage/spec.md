# poster-storage Specification

## Purpose

Keeps a local copy of each film's poster on the API's file system, serves it to the web app, and makes
sure posters are backed up together with the database. The extension fetches the poster from RTL+ and
sends the image with the capture, so the API never contacts RTL+.

## Requirements

### Requirement: Poster is stored when a film is captured

When a capture includes a poster image, the API SHALL store it as a file in its storage directory, not
in the database. The database SHALL keep only the file's relative path.

#### Scenario: Poster saved as a file

- **WHEN** a capture for program id 277130 with a poster image is saved
- **THEN** a poster file for that film, with that image, exists in the storage directory
- **AND** the film list shows that poster

#### Scenario: Re-capture replaces the poster

- **GIVEN** program id 277130 already has a poster file
- **WHEN** it is captured again with another poster image
- **THEN** the film still has exactly one poster file, with the latest image

#### Scenario: Re-capture without a poster

- **GIVEN** program id 277130 already has a poster file
- **WHEN** it is captured again without a poster image
- **THEN** the film keeps its poster file

### Requirement: Only images of the type RTL+ serves are accepted

The API SHALL accept only JPEG posters (content type `image/jpeg` and JPEG content), the only type RTL+
serves today, of at most 1 MB. The extension SHALL send a poster only when it is such an image.

#### Scenario: Poster of another type

- **WHEN** a capture's poster is declared as another image type, or its content is not a JPEG
- **THEN** the capture is rejected with a validation error and nothing is saved

#### Scenario: Poster too large

- **WHEN** a capture's poster is larger than 1 MB
- **THEN** the capture is rejected with a validation error and nothing is saved

### Requirement: A poster that cannot be fetched does not lose the capture

If the extension cannot fetch the poster, or the image host answers with something other than a
JPEG of at most 1 MB, the extension SHALL send the capture without a poster. The API SHALL save the
film and its subtitles, and the extension SHALL report that no poster was saved.

#### Scenario: Image host unavailable

- **GIVEN** the RTL+ image host answers with an error for the film's poster
- **WHEN** the owner triggers a capture
- **THEN** the film and its sentences are saved, without a poster
- **AND** the extension reports that the film was saved without a poster
- **AND** the film list shows a placeholder instead of a poster

#### Scenario: Response is not an image

- **GIVEN** the RTL+ image host answers with an HTML page for the film's poster
- **WHEN** the owner triggers a capture
- **THEN** the film is saved without a poster, and no poster file is stored

### Requirement: Posters are never left half written

A poster file SHALL become visible only once it is completely written.

#### Scenario: Write interrupted

- **GIVEN** writing a poster file breaks off halfway
- **WHEN** the film is listed
- **THEN** it shows either the previous complete poster or the placeholder, never a truncated image

### Requirement: Posters are served to the signed-in owner

The API SHALL serve each film's poster with its image content type and long-lived immutable caching,
and SHALL answer "not found" for films without a poster.

#### Scenario: Film without poster

- **WHEN** the poster of a film without a poster is requested
- **THEN** the API responds "not found"

### Requirement: Posters are part of the backup

The platform backup SHALL include the poster folder together with the Film Tracker database, and a
restore SHALL bring back both, so that every restored film path points to an existing poster file.

#### Scenario: Backup contains database and posters

- **WHEN** a Film Tracker backup is created
- **THEN** it contains the database dump and every poster file

#### Scenario: Data is kept across deployments

- **GIVEN** posters have been stored
- **WHEN** a new API version is deployed
- **THEN** the posters are still served

# Spec Delta

## Purpose

Keeps a local copy of each film's poster on the API's file system, serves it to the web app, and makes
sure posters are backed up together with the database.

## ADDED Requirements

### Requirement: Poster is downloaded when a film is captured

When a capture includes a poster address, the API SHALL download the image and store it as a file in
its storage directory, not in the database. The database SHALL keep only the file's relative path.

#### Scenario: Poster saved as a file

- **WHEN** a capture for program id 277130 with a poster address is saved
- **THEN** a poster file for that film exists in the storage directory
- **AND** the film list shows that poster

#### Scenario: Re-capture replaces the poster

- **GIVEN** program id 277130 already has a poster file
- **WHEN** it is captured again
- **THEN** the film still has exactly one poster file, with the latest image

### Requirement: Only RTL+ images are downloaded

The API SHALL download posters only over HTTPS from the RTL+ image host, SHALL accept only image
content types, and SHALL refuse responses larger than 10 MB.

#### Scenario: Poster address on another host

- **WHEN** a capture's poster address points to a host other than the RTL+ image host
- **THEN** the capture is rejected with a validation error and nothing is downloaded

#### Scenario: Response is not an image

- **WHEN** the poster address returns an HTML page
- **THEN** no poster file is stored

### Requirement: A failed poster download does not lose the capture

If the poster cannot be downloaded, the API SHALL still save the film and its subtitles, without a
poster, and SHALL report that the poster is missing in its response.

#### Scenario: Image host unavailable

- **GIVEN** the RTL+ image host does not respond
- **WHEN** a capture is submitted
- **THEN** the film and its sentences are saved
- **AND** the film list shows a placeholder instead of a poster

### Requirement: Posters are never left half written

A poster file SHALL become visible only once it is completely written.

#### Scenario: Download interrupted

- **GIVEN** a poster download breaks off halfway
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

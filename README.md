# Film Tracker

Film Tracker helps me learn German by watching films on RTL+.

While a film plays on RTL+, a browser extension captures it with one click: its details, its poster
and all of its German subtitles. The goal is to find out, from the words in a film's subtitles, how
hard the film is for my German, so that I can pick films that match my level and learn the words I
don't know yet.

A web app lists the captured films, with search and a genre filter.

Scope: RTL+ only, German subtitles only, films only (no series).

## Development

The API in `server/` needs PostgreSQL, which runs in a Podman pod:

```bash
podman kube play --replace server/dev-db-pod.yaml
cd server && cargo test
DB_URL=postgres://127.0.0.1:5490/film_tracker DB_USERNAME=postgres DB_PASSWORD=postgres PORT=8080 cargo run
podman kube down server/dev-db-pod.yaml
```

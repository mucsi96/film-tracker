# Keep the Rust version in step with server/rust-toolchain.toml.
FROM docker.io/library/rust:1.100.0-bookworm AS build
WORKDIR /src
COPY . .
RUN cargo build --release --locked

FROM gcr.io/distroless/cc-debian12:nonroot
LABEL org.opencontainers.image.source="https://github.com/mucsi96/film-tracker"
LABEL org.opencontainers.image.licenses="PolyForm-Noncommercial-1.0.0"
WORKDIR /app
COPY --from=build /src/target/release/film-tracker-server /app/film-tracker-server
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/app/film-tracker-server"]

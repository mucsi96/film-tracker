#!/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
POD_NAME="film-tracker-test"
MAX_WAIT=120

# The pod's hostPath volumes are relative to the project root.
cd "$PROJECT_DIR"

if [ "${SKIP_BUILD:-}" = "1" ]; then
  echo "Skipping image build (SKIP_BUILD=1)..."
else
  echo "Building images and client..."
  podman build -t localhost/film-tracker-server:test "$PROJECT_DIR/server" &
  server_build=$!
  podman build -t localhost/film-tracker-nlp:test "$PROJECT_DIR/nlp" &
  nlp_build=$!
  podman build -t localhost/film-tracker-mock-rtl:test "$PROJECT_DIR/test/mock_rtl" &
  mock_rtl_build=$!
  (cd "$PROJECT_DIR/client" && npm ci && npm run build) &
  client_build=$!
  # Not part of the pod: the extension tests load it into their browser.
  (cd "$PROJECT_DIR/extension" && npm ci && npm run build) &
  extension_build=$!
  wait "$server_build"
  wait "$nlp_build"
  wait "$mock_rtl_build"
  wait "$client_build"
  wait "$extension_build"
fi

test -f "$PROJECT_DIR/client/dist/index.html"

# The server downloads posters over HTTPS only, so the mock RTL+ image host
# serves HTTPS with a certificate for localhost from a test-only CA, which the
# server trusts through SSL_CERT_FILE. Made once and kept out of git.
CERTS="$PROJECT_DIR/test/certs"
if [ ! -f "$CERTS/mock-rtl.crt" ]; then
  echo "Creating the test CA and the mock RTL+ certificate..."
  mkdir -p "$CERTS"
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=Film Tracker test CA" \
    -keyout "$CERTS/ca.key" -out "$CERTS/ca.crt" 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -subj "/CN=localhost" \
    -keyout "$CERTS/mock-rtl.key" -out "$CERTS/mock-rtl.csr" 2>/dev/null
  openssl x509 -req -in "$CERTS/mock-rtl.csr" -CA "$CERTS/ca.crt" -CAkey "$CERTS/ca.key" \
    -CAcreateserial -days 3650 -out "$CERTS/mock-rtl.crt" \
    -extfile <(printf 'subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n') \
    2>/dev/null
  # The mock runs as a non-root user inside its container.
  chmod 644 "$CERTS/mock-rtl.key"
fi

echo "Cleaning up existing pod..."
podman kube down "$PROJECT_DIR/test/test-pod.yaml" 2>/dev/null || true

echo "Starting pod..."
podman kube play "$PROJECT_DIR/test/test-pod.yaml"

container_state() {
  podman inspect "$1" \
    --format 'status={{.State.Status}} exit={{.State.ExitCode}} error={{.State.Error}}' \
    2>&1 || true
}

CONTAINERS=$(podman pod inspect "$POD_NAME" --format '{{range .Containers}}{{.Name}} {{end}}')

dump_logs() {
  for c in $CONTAINERS; do
    echo "$c" | grep -q "infra" && continue
    echo "=== $c === $(container_state "$c")"
    podman logs "$c" 2>&1 | tail -20
  done
}

echo "Waiting for all containers to become healthy..."
for container in $CONTAINERS; do
  echo "$container" | grep -q "infra" && continue
  echo "  Waiting for $container..."
  ELAPSED=0
  # Run the probe on demand: some Podman setups never schedule healthchecks,
  # so .State.Health.Status alone may never become "healthy".
  until podman healthcheck run "$container" > /dev/null 2>&1; do
    if [ "$(podman inspect "$container" --format '{{.State.Status}}' 2>/dev/null)" = "exited" ]; then
      echo "$container exited before becoming healthy: $(container_state "$container")"
      dump_logs
      exit 1
    fi
    if [ "$ELAPSED" -ge "$MAX_WAIT" ]; then
      echo "Timeout waiting for $container to become healthy: $(container_state "$container")"
      dump_logs
      exit 1
    fi
    sleep 2
    ELAPSED=$((ELAPSED + 2))
  done
  echo "  $container is healthy"
done

echo "All services are ready on http://localhost:8150"

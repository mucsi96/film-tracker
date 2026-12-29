#!/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# One pod per checkout, so worktrees never replace each other's pod.
CHECKOUT="$(basename "$PROJECT_DIR" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9-]/-/g')"
POD_NAME="film-tracker-test-$CHECKOUT"
# test-pod.yaml with this checkout's pod name; pod_down.sh takes the pod down with it.
POD_YAML="$PROJECT_DIR/test/.pod.yaml"
# Where the pod is, for the test suite (test/pod.ts), pod_down.sh and CI.
POD_ENV="$PROJECT_DIR/test/.pod.env"
MAX_WAIT=120

# The pod's hostPath volumes are relative to the project root.
cd "$PROJECT_DIR"

# The ID of each image this run builds, so the pod runs this checkout's build even
# when another checkout tags its own build localhost/film-tracker-*:test meanwhile.
IID_DIR="$(mktemp -d)"
trap 'rm -rf "$IID_DIR"' EXIT

build_image() {
  podman build --iidfile "$IID_DIR/$1" -t "localhost/film-tracker-$1:test" "$2"
}

if [ "${SKIP_BUILD:-}" = "1" ]; then
  echo "Skipping image build (SKIP_BUILD=1)..."
else
  echo "Building images and client..."
  build_image server "$PROJECT_DIR/server" &
  server_build=$!
  build_image nlp "$PROJECT_DIR/nlp" &
  nlp_build=$!
  build_image mock-rtl "$PROJECT_DIR/test/mock_rtl" &
  mock_rtl_build=$!
  build_image mock-tmdb "$PROJECT_DIR/test/mock_tmdb" &
  mock_tmdb_build=$!
  build_image mock-learn-language "$PROJECT_DIR/test/mock_learn_language" &
  mock_learn_language_build=$!
  build_image mock-openai "$PROJECT_DIR/test/mock_openai" &
  mock_openai_build=$!
  (cd "$PROJECT_DIR/client" && npm ci && npm run build) &
  client_build=$!
  # Not part of the pod: the extension tests load it into their browser.
  (cd "$PROJECT_DIR/extension" && npm ci && npm run build) &
  extension_build=$!
  wait "$server_build"
  wait "$nlp_build"
  wait "$mock_rtl_build"
  wait "$mock_tmdb_build"
  wait "$mock_learn_language_build"
  wait "$mock_openai_build"
  wait "$client_build"
  wait "$extension_build"
fi

test -f "$PROJECT_DIR/client/dist/index.html"

echo "Cleaning up existing pod..."
rm -f "$POD_ENV"
if [ -f "$POD_YAML" ]; then
  podman kube down "$POD_YAML" 2>/dev/null || true
fi
SUBSTITUTIONS=(-e "s/^  name: film-tracker-test\$/  name: $POD_NAME/")
# Without a build (SKIP_BUILD=1) the pod runs the :test tags.
for iidfile in "$IID_DIR"/*; do
  [ -f "$iidfile" ] || continue
  SUBSTITUTIONS+=(-e "s|image: localhost/film-tracker-$(basename "$iidfile"):test\$|image: $(cat "$iidfile")|")
done
sed "${SUBSTITUTIONS[@]}" "$PROJECT_DIR/test/test-pod.yaml" > "$POD_YAML"
grep -q "^  name: $POD_NAME\$" "$POD_YAML"
if [ "${SKIP_BUILD:-}" != "1" ] && grep -q "image: localhost/film-tracker-" "$POD_YAML"; then
  echo "test/test-pod.yaml uses an image pod_up.sh does not build"
  exit 1
fi

echo "Starting pod $POD_NAME..."
# Podman picks a free host port for each, on 127.0.0.1 only, so pods of other
# checkouts and apps never clash and the test database stays off the network.
podman kube play \
  --publish 127.0.0.1::80 \
  --publish 127.0.0.1::5432 \
  --publish 127.0.0.1::8153 \
  --publish 127.0.0.1::8154 \
  --publish 127.0.0.1::8155 \
  --publish 127.0.0.1::8156 \
  --publish 127.0.0.1::8157 \
  "$POD_YAML"

# The host port Podman chose for a container port, read from "127.0.0.1:<port>".
host_port() {
  local address
  address="$(podman port "$POD_NAME-$1" "$2")"
  echo "${address##*:}"
}

# Written before the health checks, so CI can collect the logs of a pod that never became healthy.
BASE_URL="http://localhost:$(host_port traefik 80)"
cat > "$POD_ENV" <<EOF
POD_NAME=$POD_NAME
BASE_URL=$BASE_URL
DB_PORT=$(host_port db 5432)
OIDC_URL=http://localhost:$(host_port mock-oidc 8153)
RTL_URL=http://localhost:$(host_port mock-rtl 8154)
TMDB_URL=http://localhost:$(host_port mock-tmdb 8155)
LEARN_LANGUAGE_URL=http://localhost:$(host_port mock-learn-language 8156)
OPENAI_URL=http://localhost:$(host_port mock-openai 8157)
EOF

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

echo "All services are ready on $BASE_URL"

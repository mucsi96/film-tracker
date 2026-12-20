#!/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "Stopping pod..."
# pod_up.sh rendered it with this checkout's pod name, so other checkouts' pods keep running.
if [ -f "$PROJECT_DIR/test/.pod.yaml" ]; then
  podman kube down "$PROJECT_DIR/test/.pod.yaml" 2>/dev/null || true
fi
# The addresses go with the pod, so the tests fail with the hint to start it.
rm -f "$PROJECT_DIR/test/.pod.env"

echo "Pod stopped and cleaned up."

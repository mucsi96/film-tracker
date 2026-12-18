#!/bin/bash

set -euo pipefail

: "${AZURE_KEYVAULT_NAME:?Environment variable AZURE_KEYVAULT_NAME is required}"
: "${SERVER_IMAGE:?Set the versioned server image to deploy}"
if [[ ! "$SERVER_IMAGE" =~ ^ghcr\.io/.+(:[1-9][0-9]*|@sha256:[a-f0-9]{64})$ ]]; then
    printf '%s\n' 'SERVER_IMAGE must use GHCR with a release version or sha256 digest.' >&2
    exit 1
fi

# Must match the names the platform infrastructure created for this app.
NAMESPACE=film-tracker
SERVER_RELEASE_NAME=film-tracker-server
CLIENT_RELEASE_NAME=film-tracker-client
SERVICE_ACCOUNT_NAME=film-tracker-api-workload-identity

AZURE_KEYVAULT_ENDPOINT="https://${AZURE_KEYVAULT_NAME}.vault.azure.net/"

# Keep the kubeconfig in RAM and delete it on exit.
KUBECONFIG=$(mktemp /dev/shm/kubeconfig.XXXXXX)
export KUBECONFIG
trap 'rm -f "$KUBECONFIG"' EXIT

NAMESPACE=$NAMESPACE "$(dirname "$0")/pull_kubeconfig.sh"

secret() {
    az keyvault secret show --vault-name "$AZURE_KEYVAULT_NAME" --name "$1" --query value -o tsv
}

HOSTNAME=$(secret hostname)
API_CLIENT_ID=$(secret api-client-id)
AUTH_CONFIG=$(secret forward-auth-config)
AUTH_RELEASE=$(jq -er '.release_name | select(type == "string" and length > 0)' <<<"$AUTH_CONFIG")
PROXY_AUTH=$(jq -ce '.auth | select(.proxyService | type == "string" and length > 0) | select(.proxyPort | type == "number") | select(.mode == "api-token")' <<<"$AUTH_CONFIG")
CLIENT_STORAGE_CONFIG=$(secret client-storage-config)
CLIENT_ORIGIN=$(jq -er '.hostname | select(test("^[a-z0-9.-]+\\.web\\.core\\.windows\\.net$"))' <<<"$CLIENT_STORAGE_CONFIG")

echo "Updating Helm repositories..."
helm repo add mucsi96 https://mucsi96.github.io/k8s-helm-charts --force-update

# Look versions up in https://mucsi96.github.io/k8s-helm-charts/index.yaml.
serverChartVersion=7.0.0
staticClientAppChartVersion=5.0.0

helm status "$AUTH_RELEASE" --namespace "$NAMESPACE" >/dev/null
helm show chart mucsi96/rust-app --version "$serverChartVersion" >/dev/null
helm show chart mucsi96/static-client-app --version "$staticClientAppChartVersion" >/dev/null

echo "Deploying server: $SERVER_IMAGE using rust-app chart $serverChartVersion"

# No CPU limit: on a small node it only throttles startup. The chart sets
# none by default; `--set resources.limits.cpu=null` would render `cpu: null`,
# which Helm 4's server-side apply reads as a limit of 0. The memory request
# and limit are the delivery template's starting point for a Rust API, until the
# idle working set of the first deployed pod is measured; the limit bounds the
# process. The storage volume is p07's `film-tracker-app` hostPath volume.
helm upgrade "$SERVER_RELEASE_NAME" mucsi96/rust-app \
    --install \
    --reset-values \
    --namespace "$NAMESPACE" \
    --version "$serverChartVersion" \
    --set-string image="$SERVER_IMAGE" \
    --set host="$HOSTNAME" \
    --set basePath=/api \
    --set-json auth="$PROXY_AUTH" \
    --set clientId="$API_CLIENT_ID" \
    --set serviceAccountName="$SERVICE_ACCOUNT_NAME" \
    --set env.AZURE_KEYVAULT_ENDPOINT="$AZURE_KEYVAULT_ENDPOINT" \
    --set env.STORAGE_DIRECTORY=/app/storage \
    --set 'persistentVolumeClaims[0].name=film-tracker-pvc' \
    --set 'persistentVolumeClaims[0].volumeName=film-tracker-app' \
    --set 'persistentVolumeClaims[0].mountPath=/app/storage' \
    --set 'persistentVolumeClaims[0].accessMode=ReadWriteOnce' \
    --set-string 'persistentVolumeClaims[0].storageClassName=' \
    --set 'persistentVolumeClaims[0].storage=5Gi' \
    --set resources.requests.memory=64Mi \
    --set resources.requests.cpu=25m \
    --set resources.limits.memory=256Mi \
    --wait

echo "Updating client gateway using static-client-app chart $staticClientAppChartVersion"

helm upgrade "$CLIENT_RELEASE_NAME" mucsi96/static-client-app \
    --install \
    --reset-values \
    --namespace "$NAMESPACE" \
    --version "$staticClientAppChartVersion" \
    --set-string staticOrigin="$CLIENT_ORIGIN" \
    --set host="$HOSTNAME" \
    --set-json auth="$PROXY_AUTH" \
    --wait

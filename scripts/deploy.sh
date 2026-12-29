#!/bin/bash

set -euo pipefail

: "${AZURE_KEYVAULT_NAME:?Environment variable AZURE_KEYVAULT_NAME is required}"
: "${SERVER_IMAGE:?Set the versioned server image to deploy}"
: "${NLP_IMAGE:?Set the versioned NLP image to deploy}"
for image_var in SERVER_IMAGE NLP_IMAGE; do
    if [[ ! "${!image_var}" =~ ^ghcr\.io/.+(:[1-9][0-9]*|@sha256:[a-f0-9]{64})$ ]]; then
        printf '%s\n' "$image_var must use GHCR with a release version or sha256 digest." >&2
        exit 1
    fi
done

# Must match the names the platform infrastructure created for this app.
NAMESPACE=film-tracker
SERVER_RELEASE_NAME=film-tracker-server
NLP_RELEASE_NAME=film-tracker-nlp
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
serverChartVersion=8.0.0
nlpChartVersion=2.0.0
staticClientAppChartVersion=5.0.0

helm status "$AUTH_RELEASE" --namespace "$NAMESPACE" >/dev/null
helm show chart mucsi96/rust-app --version "$serverChartVersion" >/dev/null
helm show chart mucsi96/python-app --version "$nlpChartVersion" >/dev/null
helm show chart mucsi96/static-client-app --version "$staticClientAppChartVersion" >/dev/null

echo "Deploying NLP service: $NLP_IMAGE using python-app chart $nlpChartVersion"

# The NLP service is reached only by the API, through the release's ClusterIP
# Service, so it has no route, no auth and no service account identity.
# Memory is sized from the process measured in the image (VmRSS/VmHWM,
# 2026-12-29): about 415Mi idle with de_core_news_md loaded, at most 685Mi
# resident between films (Python keeps what it allocated; it settles at 660Mi
# from the third film on), and a peak of 790Mi for 1,500-cue films and 1,017Mi
# for 3,000 cues. The request covers the resident memory between films. The limit
# leaves about 60% headroom over a usual film and 25% over 3,000 cues. CPU keeps
# the chart defaults (10m request, no limit): a capture is a few seconds of CPU.
helm upgrade "$NLP_RELEASE_NAME" mucsi96/python-app \
    --install \
    --reset-values \
    --namespace "$NAMESPACE" \
    --version "$nlpChartVersion" \
    --set-string image="$NLP_IMAGE" \
    --set route.enabled=false \
    --set resources.requests.memory=704Mi \
    --set resources.limits.memory=1280Mi \
    --wait

echo "Deploying server: $SERVER_IMAGE using rust-app chart $serverChartVersion"

# Requests are sized from the idle pod measured with `kubectl top` after the
# first deploy (server 1, 2026-12-18): 1m CPU and 3Mi memory. 16Mi leaves room
# for the database pool, the OIDC key cache and request buffers; 10m matches the
# chart default. The limits bound the process: 128Mi still leaves headroom for
# 5 MB capture bodies, posters of up to 1 MB included, and 500m keeps a
# busy request from taking the node while leaving startup unthrottled in
# practice. Set the CPU limit to a real value, never `null`: Helm 4 renders
# `cpu: null`, which server-side apply reads as a limit of 0.
# The storage volume is p07's `film-tracker-app` hostPath volume. NLP_URL is
# the NLP release's ClusterIP Service, on the python-app chart's port 8080.
# The TMDB and OpenAI API keys come from Key Vault; only the addresses are set here.
# LEARN_LANGUAGE_URL is Learn Language's ClusterIP Service: its internal
# endpoints lie outside the publicly routed /api. Which of its words count as
# known is chosen in the web app's Settings.
helm upgrade "$SERVER_RELEASE_NAME" mucsi96/rust-app \
    --install \
    --reset-values \
    --namespace "$NAMESPACE" \
    --version "$serverChartVersion" \
    --set-string image="$SERVER_IMAGE" \
    --set host="$HOSTNAME" \
    --set-json auth="$PROXY_AUTH" \
    --set clientId="$API_CLIENT_ID" \
    --set serviceAccountName="$SERVICE_ACCOUNT_NAME" \
    --set env.AZURE_KEYVAULT_ENDPOINT="$AZURE_KEYVAULT_ENDPOINT" \
    --set env.STORAGE_DIRECTORY=/app/storage \
    --set env.NLP_URL="http://$NLP_RELEASE_NAME:8080" \
    --set env.TMDB_BASE_URL=https://api.themoviedb.org \
    --set env.OPENAI_BASE_URL=https://api.openai.com \
    --set env.LEARN_LANGUAGE_URL=http://learn-language-server.learn-language.svc.cluster.local:8080/ \
    --set 'persistentVolumeClaims[0].name=film-tracker-pvc' \
    --set 'persistentVolumeClaims[0].volumeName=film-tracker-app' \
    --set 'persistentVolumeClaims[0].mountPath=/app/storage' \
    --set 'persistentVolumeClaims[0].accessMode=ReadWriteOnce' \
    --set-string 'persistentVolumeClaims[0].storageClassName=' \
    --set 'persistentVolumeClaims[0].storage=5Gi' \
    --set resources.requests.memory=16Mi \
    --set resources.requests.cpu=10m \
    --set resources.limits.memory=128Mi \
    --set resources.limits.cpu=500m \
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

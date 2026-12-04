#!/usr/bin/env bash
# =============================================================================
# Sovereign Agent Port — Google Cloud Run Deployment Script
# =============================================================================
# SAFETY CONTRACT:
# - Strictly DRY-RUN by default: prints exact `gcloud` commands and exits 0.
# - Pass `--apply` explicitly to execute `gcloud run deploy`.
# - Zero secrets required: stateless public demonstrator with ephemeral demo keys.
# - Target: port.human.tech | europe-west1 | min-instances=0 | max-instances=4
# =============================================================================

set -euo pipefail

APPLY=false
MAP_DOMAIN=false

SERVICE_NAME="${SERVICE_NAME:-sovereign-agent-port}"
REGION="${REGION:-europe-west1}"
CUSTOM_DOMAIN="${CUSTOM_DOMAIN:-port.human.tech}"
GCP_PROJECT="${GCP_PROJECT:-${GOOGLE_CLOUD_PROJECT:-}}"
IMAGE_URI="${IMAGE_URI:-}"
MIN_INSTANCES="${MIN_INSTANCES:-0}"
MAX_INSTANCES="${MAX_INSTANCES:-4}"
CONTAINER_PORT="${CONTAINER_PORT:-3000}"
CPU="${CPU:-1}"
MEMORY="${MEMORY:-512Mi}"
CONCURRENCY="${CONCURRENCY:-80}"
TIMEOUT="${TIMEOUT:-60}"
SOVEREIGN_PORT_ID="${SOVEREIGN_PORT_ID:-sovereign-port-public-demo-01}"
SOVEREIGN_JURISDICTION="${SOVEREIGN_JURISDICTION:-SG}"

usage() {
  cat <<'EOF'
Usage: deploy/cloud-run.sh [OPTIONS]

Deploys the Sovereign Agent Port public demonstrator to Google Cloud Run.
Strictly DRY-RUN by default; no cloud changes are made unless --apply is passed.

Options:
  --apply              Execute the Cloud Run deployment command via gcloud
  --map-domain         When combined with --apply, also run custom domain mapping
  --project <id>       GCP project ID (or set GCP_PROJECT / GOOGLE_CLOUD_PROJECT)
  --region <region>    Cloud Run region (default: europe-west1)
  --service <name>     Cloud Run service name (default: sovereign-agent-port)
  --domain <host>      Custom domain target (default: port.human.tech)
  --image <uri>        Pre-built container image URI (defaults to --source=.)
  -h, --help           Show this help message

Environment overrides:
  SERVICE_NAME, REGION, CUSTOM_DOMAIN, GCP_PROJECT, IMAGE_URI,
  MIN_INSTANCES (default: 0), MAX_INSTANCES (default: 4),
  CONTAINER_PORT (default: 3000), CPU (default: 1), MEMORY (default: 512Mi),
  CONCURRENCY (default: 80), TIMEOUT (default: 60),
  SOVEREIGN_PORT_ID, SOVEREIGN_JURISDICTION
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --apply)
      APPLY=true
      shift
      ;;
    --map-domain)
      MAP_DOMAIN=true
      shift
      ;;
    --project)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --project requires a non-empty value" >&2
        exit 2
      fi
      GCP_PROJECT="$2"
      shift 2
      ;;
    --region)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --region requires a non-empty value" >&2
        exit 2
      fi
      REGION="$2"
      shift 2
      ;;
    --service)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --service requires a non-empty value" >&2
        exit 2
      fi
      SERVICE_NAME="$2"
      shift 2
      ;;
    --domain)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --domain requires a non-empty value" >&2
        exit 2
      fi
      CUSTOM_DOMAIN="$2"
      shift 2
      ;;
    --image)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --image requires a non-empty value" >&2
        exit 2
      fi
      IMAGE_URI="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

DISPLAY_PROJECT="${GCP_PROJECT:-<GCP_PROJECT_ID>}"
ENV_VARS="NODE_ENV=production,SOVEREIGN_HOST=0.0.0.0,SOVEREIGN_PORT_ID=${SOVEREIGN_PORT_ID},SOVEREIGN_JURISDICTION=${SOVEREIGN_JURISDICTION}"
LABELS="app=sovereign-agent-port,role=public-demonstrator,domain=port-human-tech"

DEPLOY_CMD=(
  gcloud run deploy "${SERVICE_NAME}"
  --project="${DISPLAY_PROJECT}"
  --region="${REGION}"
)

if [[ -n "${IMAGE_URI}" ]]; then
  DEPLOY_CMD+=(--image="${IMAGE_URI}")
else
  DEPLOY_CMD+=(--source=.)
fi

DEPLOY_CMD+=(
  --port="${CONTAINER_PORT}"
  --allow-unauthenticated
  --min-instances="${MIN_INSTANCES}"
  --max-instances="${MAX_INSTANCES}"
  --cpu="${CPU}"
  --memory="${MEMORY}"
  --concurrency="${CONCURRENCY}"
  --timeout="${TIMEOUT}"
  --ingress=all
  --set-env-vars="${ENV_VARS}"
  --labels="${LABELS}"
)

DOMAIN_MAP_CMD=(
  gcloud beta run domain-mappings create
  --project="${DISPLAY_PROJECT}"
  --region="${REGION}"
  --service="${SERVICE_NAME}"
  --domain="${CUSTOM_DOMAIN}"
)

format_arg() {
  local arg="$1"
  if [[ "${arg}" =~ ^[A-Za-z0-9._/:=@,+-]+$ ]]; then
    printf '%s' "${arg}"
  else
    printf "'%s'" "${arg//\'/\'\\\'\'}"
  fi
}

format_cmd() {
  local idx=0
  local arg
  local total=$#
  for arg in "$@"; do
    idx=$((idx + 1))
    if [[ ${idx} -eq 1 ]]; then
      format_arg "${arg}"
    elif [[ "${arg}" == --* ]]; then
      printf ' \\\n  '
      format_arg "${arg}"
    else
      printf ' '
      format_arg "${arg}"
    fi
  done
  printf '\n'
}

if [[ "${APPLY}" != "true" ]]; then
  echo "DRY-RUN MODE (default): no changes will be applied. Pass --apply to execute."
  echo ""
  echo "Target summary:"
  echo "  Service:       ${SERVICE_NAME}"
  echo "  Region:        ${REGION}"
  echo "  Custom Domain: ${CUSTOM_DOMAIN}"
  echo "  Scaling:       min-instances=${MIN_INSTANCES}, max-instances=${MAX_INSTANCES}"
  echo "  Access:        unauthenticated public demonstrator (zero secrets required)"
  echo ""
  echo "1) Cloud Run deploy command:"
  format_cmd "${DEPLOY_CMD[@]}"
  echo ""
  echo "2) Custom domain mapping command (${CUSTOM_DOMAIN}):"
  format_cmd "${DOMAIN_MAP_CMD[@]}"
  echo ""
  echo "3) Post-deploy health verification:"
  echo "curl -fsS https://${CUSTOM_DOMAIN}/healthz"
  exit 0
fi

if [[ -z "${GCP_PROJECT}" ]]; then
  echo "ERROR: --apply requires GCP_PROJECT (or --project <id> / GOOGLE_CLOUD_PROJECT)." >&2
  exit 1
fi

if ! command -v gcloud >/dev/null 2>&1; then
  echo "ERROR: gcloud CLI is not installed or not on PATH." >&2
  exit 1
fi

echo "Applying Cloud Run deployment for ${SERVICE_NAME} in ${REGION} (project: ${GCP_PROJECT})..."
(cd "${REPO_ROOT}" && "${DEPLOY_CMD[@]}")

if [[ "${MAP_DOMAIN}" == "true" ]]; then
  echo "Creating custom domain mapping for ${CUSTOM_DOMAIN}..."
  "${DOMAIN_MAP_CMD[@]}"
else
  echo ""
  echo "Deployment complete. To map ${CUSTOM_DOMAIN} (first-time setup), run:"
  format_cmd "${DOMAIN_MAP_CMD[@]}"
fi

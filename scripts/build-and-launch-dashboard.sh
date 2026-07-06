#!/bin/zsh
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${AGENT_HARNESS_ENV_FILE:-${HOME}/.agent-harness-control-plane/control-plane.env}"
CALLER_AGENT_HARNESS_HOST="${AGENT_HARNESS_HOST:-}"
CALLER_AGENT_HARNESS_PORT="${AGENT_HARNESS_PORT:-}"
CALLER_AGENT_HARNESS_DATA_DIR="${AGENT_HARNESS_DATA_DIR:-}"
CALLER_AGENT_HARNESS_WORKFLOW_DIR="${AGENT_HARNESS_WORKFLOW_DIR:-}"
CALLER_AGENT_HARNESS_SKILL_DIR="${AGENT_HARNESS_SKILL_DIR:-}"
CALLER_AGENT_HARNESS_WORKER_MODE="${AGENT_HARNESS_WORKER_MODE:-}"
CALLER_AGENT_HARNESS_OPEN_DASHBOARD="${AGENT_HARNESS_OPEN_DASHBOARD:-}"

if [[ ! -f "${ENV_FILE}" ]]; then
  if [[ -n "${CALLER_AGENT_HARNESS_DATA_DIR}" ]]; then
    "${REPO_DIR}/scripts/setup-control-plane-storage.sh" --env-file "${ENV_FILE}" --data-dir "${CALLER_AGENT_HARNESS_DATA_DIR}"
  else
    "${REPO_DIR}/scripts/setup-control-plane-storage.sh" --env-file "${ENV_FILE}"
  fi
fi

set -a
source "${ENV_FILE}"
set +a

export AGENT_HARNESS_HOST="${CALLER_AGENT_HARNESS_HOST:-${AGENT_HARNESS_HOST:-127.0.0.1}}"
export AGENT_HARNESS_PORT="${CALLER_AGENT_HARNESS_PORT:-${AGENT_HARNESS_PORT:-4317}}"
export AGENT_HARNESS_DATA_DIR="${CALLER_AGENT_HARNESS_DATA_DIR:-${AGENT_HARNESS_DATA_DIR:-}}"
export AGENT_HARNESS_WORKFLOW_DIR="${CALLER_AGENT_HARNESS_WORKFLOW_DIR:-${AGENT_HARNESS_WORKFLOW_DIR:-${REPO_DIR}/workflows}}"
export AGENT_HARNESS_SKILL_DIR="${CALLER_AGENT_HARNESS_SKILL_DIR:-${AGENT_HARNESS_SKILL_DIR:-${REPO_DIR}/src/skills/manifests}}"
export AGENT_HARNESS_WORKER_MODE="${CALLER_AGENT_HARNESS_WORKER_MODE:-${AGENT_HARNESS_WORKER_MODE:-api-worker}}"
export AGENT_HARNESS_OPEN_DASHBOARD="${CALLER_AGENT_HARNESS_OPEN_DASHBOARD:-${AGENT_HARNESS_OPEN_DASHBOARD:-1}}"
export AGENT_HARNESS_MAX_OPEN_FILES="${AGENT_HARNESS_MAX_OPEN_FILES:-4096}"

if ! ulimit -n "${AGENT_HARNESS_MAX_OPEN_FILES}" >/dev/null 2>&1; then
  printf "Warning: unable to raise open-file limit to %s; current limit is %s.\n" "${AGENT_HARNESS_MAX_OPEN_FILES}" "$(ulimit -n)" >&2
fi

if [[ -z "${AGENT_HARNESS_DATA_DIR:-}" ]]; then
  echo "AGENT_HARNESS_DATA_DIR is required. Run scripts/setup-control-plane-storage.sh." >&2
  exit 1
fi

HARNESS_ROOT="${AGENT_HARNESS_DATA_DIR}/.agent-harness"
if [[ ! -d "${AGENT_HARNESS_DATA_DIR}" || ! -d "${HARNESS_ROOT}" ]]; then
  echo "Configured Aegis storage is missing: ${AGENT_HARNESS_DATA_DIR}" >&2
  echo "Choose the existing storage location or restore it before starting. To create a new empty install, run scripts/setup-control-plane-storage.sh intentionally." >&2
  exit 1
fi

if [[ ! -f "${HARNESS_ROOT}/install.json" && ! -f "${HARNESS_ROOT}/agent-harness.db" ]]; then
  echo "Configured Aegis storage has no install marker or database: ${HARNESS_ROOT}" >&2
  echo "Refusing to create a silent fallback database. Run scripts/setup-control-plane-storage.sh." >&2
  exit 1
fi

mkdir -p "${AGENT_HARNESS_DATA_DIR}/.agent-harness/logs"

NPM_BIN="${AGENT_HARNESS_NPM:-}"
PROJECT_NODE_VERSION="$(cat "${REPO_DIR}/.nvmrc" 2>/dev/null || true)"
PROJECT_NPM_BIN=""
if [[ -n "${PROJECT_NODE_VERSION}" ]]; then
  PROJECT_NPM_BIN="${HOME}/.nvm/versions/node/v${PROJECT_NODE_VERSION}/bin/npm"
fi
if [[ -z "${NPM_BIN}" && -x "${PROJECT_NPM_BIN}" ]]; then
  NPM_BIN="${PROJECT_NPM_BIN}"
fi
if [[ -z "${NPM_BIN}" && -d "${HOME}/.nvm/versions/node" ]]; then
  NPM_BIN="$(ls -dt "${HOME}"/.nvm/versions/node/*/bin/npm(N) 2>/dev/null | head -n 1 || true)"
fi
if [[ -z "${NPM_BIN}" ]]; then
  NPM_BIN="$(command -v npm)"
fi

export PATH="$(dirname "${NPM_BIN}"):${PATH}"

cd "${REPO_DIR}"

if [[ ! -d node_modules ]]; then
  "${NPM_BIN}" ci
  "${NPM_BIN}" run setup:browsers
fi

"${NPM_BIN}" run check:native || {
  printf "Rebuilding better-sqlite3 for the active Node runtime...\n" >&2
  "${NPM_BIN}" run rebuild:native
  "${NPM_BIN}" run check:native
}

"${NPM_BIN}" run build

BROWSER_HOST="${AGENT_HARNESS_HOST}"
if [[ "${BROWSER_HOST}" == "0.0.0.0" || "${BROWSER_HOST}" == "::" ]]; then
  BROWSER_HOST="127.0.0.1"
fi
DASHBOARD_URL="http://${BROWSER_HOST}:${AGENT_HARNESS_PORT}/"

printf "Starting Aegis control plane at %s\n" "${DASHBOARD_URL}"
if [[ -n "${AGENT_HARNESS_TOKEN:-}" ]]; then
  printf "Token auth is enabled. Use the configured operator token for API requests from the dashboard.\n"
fi

open_dashboard() {
  if [[ "${AGENT_HARNESS_OPEN_DASHBOARD}" == "0" ]]; then
    printf "Dashboard ready: %s\n" "${DASHBOARD_URL}"
  elif command -v open >/dev/null 2>&1; then
    open "${DASHBOARD_URL}"
  else
    printf "Dashboard ready: %s\n" "${DASHBOARD_URL}"
  fi
}

if curl -fsS "${DASHBOARD_URL}health" >/dev/null 2>&1; then
  printf "Aegis is already running at %s\n" "${DASHBOARD_URL}"
  open_dashboard
  exit 0
fi

"${NPM_BIN}" run start:control-plane &
SERVER_PID=$!

cleanup() {
  if kill -0 "${SERVER_PID}" 2>/dev/null; then
    kill "${SERVER_PID}" 2>/dev/null || true
    wait "${SERVER_PID}" 2>/dev/null || true
  fi
}
trap cleanup INT TERM EXIT

for _ in {1..60}; do
  if curl -fsS "${DASHBOARD_URL}health" >/dev/null 2>&1; then
    open_dashboard
    break
  fi
  sleep 0.5
done

if ! curl -fsS "${DASHBOARD_URL}health" >/dev/null 2>&1; then
  printf "Server did not become healthy within 30 seconds. Check the output above.\n" >&2
  exit 1
fi

wait "${SERVER_PID}"

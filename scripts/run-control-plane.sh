#!/bin/zsh
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${AGENT_HARNESS_ENV_FILE:-${HOME}/.agent-harness-control-plane/control-plane.env}"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Aegis storage is not configured. Run scripts/setup-control-plane-storage.sh first." >&2
  echo "Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

set -a
source "${ENV_FILE}"
set +a

export AGENT_HARNESS_HOST="${AGENT_HARNESS_HOST:-127.0.0.1}"
export AGENT_HARNESS_PORT="${AGENT_HARNESS_PORT:-4317}"
export AGENT_HARNESS_WORKFLOW_DIR="${AGENT_HARNESS_WORKFLOW_DIR:-${REPO_DIR}/workflows}"
export AGENT_HARNESS_SKILL_DIR="${AGENT_HARNESS_SKILL_DIR:-${REPO_DIR}/src/skills/manifests}"
export AGENT_HARNESS_WORKER_MODE="${AGENT_HARNESS_WORKER_MODE:-api-worker}"
export AGENT_HARNESS_MAX_OPEN_FILES="${AGENT_HARNESS_MAX_OPEN_FILES:-4096}"

if ! ulimit -n "${AGENT_HARNESS_MAX_OPEN_FILES}" >/dev/null 2>&1; then
  printf "Warning: unable to raise open-file limit to %s; current limit is %s.\n" "${AGENT_HARNESS_MAX_OPEN_FILES}" "$(ulimit -n)" >&2
fi

if [[ -z "${AGENT_HARNESS_DATA_DIR:-}" ]]; then
  echo "AGENT_HARNESS_DATA_DIR is required in ${ENV_FILE}. Run scripts/setup-control-plane-storage.sh." >&2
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

if [[ ! -f "dist/src/api/server.js" ]]; then
  "${NPM_BIN}" run build
fi

"${NPM_BIN}" run check:native || {
  printf "Rebuilding better-sqlite3 for the active Node runtime...\n" >&2
  "${NPM_BIN}" run rebuild:native
  "${NPM_BIN}" run check:native
}

NODE_BIN="${AGENT_HARNESS_NODE:-$(dirname "${NPM_BIN}")/node}"
if [[ ! -x "${NODE_BIN}" ]]; then
  NODE_BIN="$(command -v node)"
fi

exec "${NODE_BIN}" dist/src/api/server.js

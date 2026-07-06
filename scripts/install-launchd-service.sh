#!/bin/zsh
set -euo pipefail

LABEL="local.agent-harness.control-plane"
PLIST_PATH="${HOME}/Library/LaunchAgents/${LABEL}.plist"
CONFIG_DIR="${AGENT_HARNESS_CONFIG_DIR:-${HOME}/.agent-harness-control-plane}"
ENV_FILE="${AGENT_HARNESS_ENV_FILE:-${CONFIG_DIR}/control-plane.env}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
RUN_SCRIPT="${REPO_DIR}/scripts/run-control-plane.sh"

mkdir -p "${CONFIG_DIR}" "${HOME}/Library/LaunchAgents"

if [[ ! -f "${ENV_FILE}" || -n "${AGENT_HARNESS_DATA_DIR:-}" ]]; then
  SETUP_ARGS=(--env-file "${ENV_FILE}")
  if [[ -n "${AGENT_HARNESS_DATA_DIR:-}" ]]; then
    SETUP_ARGS+=(--data-dir "${AGENT_HARNESS_DATA_DIR}")
  fi
  "${REPO_DIR}/scripts/setup-control-plane-storage.sh" "${SETUP_ARGS[@]}"
fi

set -a
source "${ENV_FILE}"
set +a

if [[ -z "${AGENT_HARNESS_DATA_DIR:-}" ]]; then
  echo "AGENT_HARNESS_DATA_DIR is required in ${ENV_FILE}. Run scripts/setup-control-plane-storage.sh." >&2
  exit 1
fi

DATA_DIR="${AGENT_HARNESS_DATA_DIR}"
LOG_DIR="${DATA_DIR}/.agent-harness/logs"
mkdir -p "${LOG_DIR}"

chmod +x "${RUN_SCRIPT}"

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

if launchctl list "${LABEL}" >/dev/null 2>&1; then
  launchctl unload "${PLIST_PATH}" >/dev/null 2>&1 || true
fi

cat > "${PLIST_PATH}" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>${RUN_SCRIPT}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${REPO_DIR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>AGENT_HARNESS_ENV_FILE</key>
    <string>${ENV_FILE}</string>
    <key>AGENT_HARNESS_MAX_OPEN_FILES</key>
    <string>${AGENT_HARNESS_MAX_OPEN_FILES:-4096}</string>
  </dict>
  <key>SoftResourceLimits</key>
  <dict>
    <key>NumberOfFiles</key>
    <integer>${AGENT_HARNESS_MAX_OPEN_FILES:-4096}</integer>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${LOG_DIR}/control-plane.out.log</string>
  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/control-plane.err.log</string>
</dict>
</plist>
PLIST

launchctl load "${PLIST_PATH}"

echo "Installed ${LABEL}"
echo "Config: ${ENV_FILE}"
echo "Logs: ${LOG_DIR}"
echo "Health: http://127.0.0.1:4317/health"

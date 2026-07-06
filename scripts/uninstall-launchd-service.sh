#!/bin/zsh
set -euo pipefail

LABEL="local.agent-harness.control-plane"
PLIST_PATH="${HOME}/Library/LaunchAgents/${LABEL}.plist"

if launchctl list "${LABEL}" >/dev/null 2>&1; then
  launchctl unload "${PLIST_PATH}" >/dev/null 2>&1 || true
fi

rm -f "${PLIST_PATH}"

echo "Uninstalled ${LABEL}"

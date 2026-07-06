---
title: Installation
---

# Installation

Aegis is currently optimized for local development and private workstation use.

## Requirements

- Node.js 26.x
- npm 11.x matching the project runtime
- Git
- macOS or Linux
- local storage for the Aegis data directory

## Install

```sh
npm ci
npm run build
npm test
```

## Start The Dashboard

```sh
npm run launch:dashboard
```

The launcher builds the TypeScript project, starts the local API and worker, waits for `/health`, and opens the dashboard.

## Local Service

For a macOS launchd service, see [Local macOS service](../operations/local-macos-service.html).

## Configuration

Choose a stable data directory for Aegis state, run workspaces, artifacts, and secret metadata:

```sh
export AGENT_HARNESS_DATA_DIR="$HOME/.aegis"
```

Common environment variables:

- `AGENT_HARNESS_HOST`
- `AGENT_HARNESS_PORT`
- `AGENT_HARNESS_DATA_DIR`
- `AGENT_HARNESS_WORKFLOW_DIR`
- `AGENT_HARNESS_SKILL_DIR`
- `AGENT_HARNESS_TOKEN`
- `AGENT_HARNESS_WORKER_MODE`
- `AGENT_HARNESS_AGENT_TOKEN`

Binding beyond localhost requires token authentication.

Use `AGENT_HARNESS_AGENT_TOKEN` only when a headless agent client needs scoped read or steering access.

After Aegis is installed and running, continue with [Prepare a project for Aegis](../how-to/project-environment.html) and [Add model providers](../how-to/model-providers.html).

<h1 align="center">
  <img alt="" src="static/aegis-mark.svg" width="38">
  AEGIS
</h1>

<p align="center">
  <strong>Local supervised AI agent harness.</strong>
</p>

<p align="center">
  Run coding, research, planning, and workflow agents on private work with approvals, traces, and artifacts.
</p>

<p align="center">
  <a href="https://paulboutin.github.io/Aegis/">Docs</a>
  ·
  <a href="https://paulboutin.github.io/Aegis/guides/installation.html">Install</a>
  ·
  <a href="https://paulboutin.github.io/Aegis/guides/getting-started.html">Getting Started</a>
  ·
  <a href="https://paulboutin.github.io/Aegis/architecture/overview.html">Architecture</a>
  ·
  <a href="https://paulboutin.github.io/Aegis/legal/licensing.html">License FAQ</a>
</p>

## What Aegis Is

Aegis is a local supervised AI agent harness for delegating real work while keeping execution inspectable. It runs on your machine or private network, stores state and artifacts under your control, and calls hosted providers or external connectors only when a workflow explicitly needs them.

Every run keeps its context, logs, artifacts, approvals, retries, verifier output, and evidence together. The dashboard is not just chat; it is an operator console for planning work, reviewing agent activity, approving risky actions, and inspecting what happened afterward.

## Why It Exists

AI agents are useful enough to touch repositories, internal tools, schedules, research, and operational workflows. That makes supervision, evidence, and local ownership matter.

Aegis is built around:

- local-first state, workspaces, uploads, artifacts, and secrets;
- supervised execution with approvals, policy classes, verifiers, and audit trails;
- provider flexibility across local and hosted models;
- connector-backed workflows where account, scope, and side-effect boundaries are explicit;
- durable evidence so humans can review outcomes instead of trusting a final message.

## Core Capabilities

- Run agents against local projects with durable run history, artifacts, logs, and retry state.
- Build dashboards from movable, resizable components for operations, planning, calendar, and workflow views.
- Design workflows with triggers, branches, filters, agents, connector tools, output contracts, and step-level settings.
- Configure model, memory, connector, tool, output, and approval settings per agent step.
- Connect workflows to apps and APIs through reusable OAuth connectors and scoped tool settings.
- Manage Planner tasks, calendar events, conflicts, time off, and grounded schedule chat.
- Collect research sources, synthesize findings, and produce reusable outputs.
- Track approvals, failures, outputs, retry attempts, and workflow activity in a notification center.

## Dashboard

Dashboards are editable workspaces made from components you can move, resize, configure, refresh, filter, and arrange into the layout you want. Planner components bring meetings, time off, tasks, scheduling controls, conflicts, and grounded schedule chat into the same local interface.

Open **Settings → Personalization → Appearance** to preview themes and customize Aegis’s colors, wallpaper, and panel transparency. [Appearance settings](docs/how-to/settings-walkthrough.md#appearance)

<img src="docs/assets/readme/custom-dashboard.png" alt="Aegis custom dashboard with calendar, Planner conflicts, tasks, and schedule chat components" width="100%">

## Workflow Designer

Build workflows visually, configure each step, and give agents the tools they need without turning the picker into a wall of API operations. Workflows can combine schedules, manual triggers, connector tools, parser steps, coordinator handoffs, notifications, branching, filtering, retries, approval gates, and agent-backed decisions.

<img src="docs/assets/readme/workflow-designer.png" alt="Aegis workflow designer with agent tools settings" width="100%">

## Research Studio

Research projects collect sources, process selected material, and generate outputs such as briefs, Q&A sheets, study guides, slide outlines, infographics, and draft articles.

<img src="docs/assets/readme/research-studio.png" alt="Aegis research studio with source list, synthesis, and saved outputs" width="100%">

## Project Chat

Project chat gives the coordinator a durable place to inspect a selected project, answer from local context, run tools, and hand off work to agents when the request needs execution.

<img src="docs/assets/readme/project-chat.png" alt="Aegis project chat with coordinator response and run controls" width="100%">

## Notifications And Run History

Aegis keeps operational feedback visible. Notifications group failures, approvals, outputs, retry attempts, and completed deliverables so you can review what happened without hunting through logs.

<img src="docs/assets/readme/notifications.png" alt="Aegis notifications view with retry history and generated outputs" width="100%">

## Connectors And Tools

Connectors expose configured apps as workflow tools. A connector appears once in the picker, then each workflow step controls the operation, account, permissions, and inputs it needs.

<img src="docs/assets/readme/connectors.png" alt="Aegis connector catalog with searchable app integrations" width="100%">

Current connector and tool areas include Gmail, Google Workspace, GitHub, GitLab, Calendly, Slack, Discord, Linear, Jira, Zoom, Stripe, Shopify, PayPal, dashboard notifications, storage, HTTP, webhooks, artifacts, parsers, and coordinator tools.

Connector credentials, OAuth accounts, provider keys, and webhook secrets are stored locally through the settings screens.

## Quick Start

Start the local dashboard:

```sh
npm run launch:dashboard
```

The launcher installs dependencies when needed, builds the TypeScript project, starts the local API plus worker, waits for `/health`, and opens:

```text
http://127.0.0.1:4317/
```

For a macOS launchd service:

```sh
scripts/install-launchd-service.sh
```

## Useful Commands

```sh
npm run build
npm test
npm run smoke:providers
npm run dev:cli -- list-tools
```

## Configuration

- `AGENT_HARNESS_HOST` defaults to `127.0.0.1`.
- `AGENT_HARNESS_PORT` defaults to `4317`.
- `AGENT_HARNESS_DATA_DIR` points at the local storage root.
- `AGENT_HARNESS_WORKFLOW_DIR` defaults to `workflows`.
- `AGENT_HARNESS_SKILL_DIR` defaults to `src/skills/manifests`.
- `AGENT_HARNESS_TOKEN` enables bearer-token API access.
- `AGENT_HARNESS_WORKER_MODE` controls API and worker behavior.

## Documentation Site

The documentation site is published with GitHub Pages:

```text
https://paulboutin.github.io/Aegis/
```

The source lives under `docs/` and is deployed by `.github/workflows/docs.yml`.

Preview it locally with:

```sh
npm run docs:serve
```

Then open `http://127.0.0.1:4000/`.

## Repository Layout

- `src/` runtime, API, workflow, dashboard, connector, and tool implementation
- `src/tools/` executable tool family implementations
- `src/skills/` skill registry and built-in manifests
- `workflows/` workflow template definitions
- `schemas/` versioned runtime contracts
- `docs/architecture/` system and runtime design notes
- `docs/operations/` local deployment and service operation notes
- `examples/` sample inputs and outputs

## License

Aegis is source-available under the [Aegis Sustainable Use License](LICENSE.md). Personal, non-commercial, and internal self-hosted use are free. Commercial hosting, embedding, resale, managed customer deployments, and enterprise features require a commercial or enterprise license.

Enterprise-only source files, when present, are governed by [LICENSE_EE.md](LICENSE_EE.md). See the [licensing FAQ](https://paulboutin.github.io/Aegis/legal/licensing.html) for the practical licensing details.

## Community

- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Support](SUPPORT.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [GitHub branch protection](https://paulboutin.github.io/Aegis/operations/github-branch-protection.html)

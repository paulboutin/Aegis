# Security Policy

Aegis runs agents against local projects, credentials, connectors, and private context. Please report security issues privately.

## Supported Versions

The project is pre-1.0. Security fixes target the current `main` branch unless maintainers publish a supported release policy.

## Reporting A Vulnerability

Do not open a public issue for suspected vulnerabilities.

Preferred reporting path:

1. Use GitHub's private vulnerability reporting for this repository, if enabled.
2. If private reporting is unavailable, contact the maintainers through the project's private support channel before sharing details publicly.

Include:

- affected version or commit;
- reproduction steps;
- expected and actual impact;
- affected policy class, connector, API route, workflow, or local file boundary;
- whether secrets, tokens, local files, model prompts, artifacts, or approvals are exposed;
- any proof-of-concept code needed to reproduce the issue.

## Security-Sensitive Areas

Please use the private reporting path for issues involving:

- auth bypass or bearer token leakage;
- arbitrary file read/write outside the workspace boundary;
- approval bypass;
- unsafe connector credential use;
- secret exposure in logs, artifacts, prompts, traces, or backups;
- unintended network exposure;
- self-development or repo mutation policy bypass;
- remote code execution;
- cross-site scripting in the dashboard.

## Disclosure

Maintainers will confirm receipt, investigate, and coordinate a fix before public disclosure when possible. Please give maintainers reasonable time to respond before sharing details publicly.

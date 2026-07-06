# Contributing

Thanks for helping improve Aegis.

Aegis is a local-first agent operations console. Contributions should preserve the product's core trust model: local control, explicit policy boundaries, human-owned approvals, durable traces, and reviewable artifacts.

## Before You Start

- Search existing issues and pull requests before opening a new one.
- Use issue templates for bugs, feature requests, and questions.
- For security issues, follow `SECURITY.md` instead of opening a public issue.
- For licensing questions, read `LICENSE.md`, `LICENSE_EE.md`, and `docs/legal/licensing.md`.

## Development Setup

```sh
npm ci
npm run build
npm test
```

Start the local dashboard with:

```sh
npm run launch:dashboard
```

## Pull Requests

Good pull requests are small, reviewable, and tied to a clear behavior change.

Before opening a pull request:

- run `npm run build`;
- run `npm test` when code behavior changes;
- update docs for user-facing, operational, security, or licensing changes;
- include screenshots for dashboard changes;
- describe approval, policy, migration, or security implications when relevant.

## Engineering Principles

- Prefer existing runtime, policy, connector, and dashboard patterns.
- Keep high-risk actions approval-gated and auditable.
- Preserve local-first defaults.
- Do not add silent network calls, background automation, or credential use.
- Keep artifacts, traces, approvals, and verifier output inspectable.
- Avoid broad rewrites unless the issue or roadmap item calls for them.

## Licensing Of Contributions

By contributing, you agree that your contribution is provided under the repository's applicable license. Community source is licensed under the Aegis Sustainable Use License unless a file is marked as enterprise-only or another license applies.

Do not contribute code you cannot license to the project.

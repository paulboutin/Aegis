# ADR 0006: Workspace Writes Allowed, External Writes Approval-Gated

## Decision

Runs may write freely inside their isolated workspace. External writes require explicit approval checkpoints.

## Rationale

- supports useful autonomous work without expanding risk too far
- aligns with the initial coding workflow where PR creation is deferred


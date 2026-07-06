# ADR 0004: Local DB Plus Job Engine

## Decision

Canonical state will live in a local database and runs will advance through a local job engine owned by the orchestrator.

## Rationale

- durability across process restart
- deterministic state transitions
- simpler than adopting a heavier distributed workflow engine in v1


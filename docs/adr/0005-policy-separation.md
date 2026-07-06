# ADR 0005: Policy Separation From Orchestration

## Decision

Policy decisions are modeled as a separate layer from stage orchestration, even if both are implemented in-process initially.

## Rationale

- keeps safety logic testable
- prevents worker logic from owning approval boundaries
- creates a clean path to stronger policy services later


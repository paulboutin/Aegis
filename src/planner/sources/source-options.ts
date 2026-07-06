export function boundedPlannerSourcePositiveInteger(value: number | undefined, fallback: number, max: number): number {
  if (value === undefined) {
    return fallback;
  }
  return Math.max(1, Math.min(Math.trunc(value), max));
}

export function boundedPlannerSourceNonnegativeInteger(value: number | undefined, fallback: number, max: number): number {
  if (value === undefined) {
    return fallback;
  }
  return Math.max(0, Math.min(Math.trunc(value), max));
}

export function fallbackPlannerSourcePositiveInteger(value: number | undefined, fallback: number, max: number): number {
  if (!Number.isFinite(value) || !value || value <= 0) {
    return fallback;
  }
  return Math.max(1, Math.min(Math.floor(value), max));
}

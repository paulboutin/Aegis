export function userFacingRunFailureReason(reason: unknown): string {
  const raw = String(reason ?? "").trim();
  if (!raw) {
    return "The run failed before completion.";
  }
  if (/\blisten\s+EPERM\b|\bEACCES\b|\bbind\b.*\bdenied\b|\blocal service binding\b|\bpermission denied\b/i.test(raw)) {
    return "I could not verify the runtime because local service binding was denied.";
  }
  if (/\bbrowser\b.*\b(unavailable|not available|missing|crash|crashed|exited)\b|\bchrome\b.*\b(crash|crashed|exited|unavailable)\b/i.test(raw)) {
    return "Browser inspection failed because the browser tooling was unavailable or crashed.";
  }
  if (/\bverifier\b|\bverification\b|\bnpm (?:run )?(?:test|verify|build)\b|\btest failed\b/i.test(raw)) {
    return "Verification failed; inspect the verifier output before retrying or promoting the run.";
  }
  if (/\bapproval\b|\bpolicy denied\b|\boutside active profile allowlist\b|\brequires approval\b/i.test(raw)) {
    return "The run stopped at an approval or policy gate.";
  }
  if (/\bmodel-provider-unavailable\b|\bmodel\b.*\b(capacity|unavailable|timeout|timed out)\b/i.test(raw)) {
    return "The selected model provider was unavailable before the run could finish.";
  }
  if (/\boperator\b.*\b(cancel|canceled|cancelled|stop|stopped)\b|\bstopped by operator\b|\btask stopped\b/i.test(raw)) {
    return "The run was stopped by the operator.";
  }
  return raw;
}

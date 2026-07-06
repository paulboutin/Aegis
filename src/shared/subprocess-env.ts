export const DEFAULT_SUBPROCESS_ENV_ALLOWLIST = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TEMP",
  "TMP",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TERM",
  "NO_COLOR",
  "FORCE_COLOR",
  "CI",
  "SystemRoot",
  "WINDIR",
  "COMSPEC",
  "PATHEXT"
] as const;

export interface BoundedSubprocessEnvironmentOptions {
  allowedKeys?: readonly string[];
  extraEnv?: Record<string, string | undefined>;
  sourceEnv?: NodeJS.ProcessEnv;
}

export function createBoundedSubprocessEnvironment(
  options: BoundedSubprocessEnvironmentOptions = {}
): NodeJS.ProcessEnv {
  const sourceEnv = options.sourceEnv ?? process.env;
  const env: NodeJS.ProcessEnv = {};

  for (const key of options.allowedKeys ?? DEFAULT_SUBPROCESS_ENV_ALLOWLIST) {
    const value = sourceEnv[key];
    if (value !== undefined) {
      env[key] = value;
    }
  }

  for (const [key, value] of Object.entries(options.extraEnv ?? {})) {
    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }

  return env;
}

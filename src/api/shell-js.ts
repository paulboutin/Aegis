import { SHELL_STATE_BOOTSTRAP_JS } from "./shell-js-fragments/state-bootstrap";
import { SHELL_CHAT_RUNS_JS } from "./shell-js-fragments/chat-runs";
import { SHELL_ARTIFACT_PANEL_JS } from "./shell-js-fragments/artifact-panel";
import { SHELL_AGENT_OVERLAYS_JS } from "./shell-js-fragments/agent-overlays";
import { SHELL_UTILITIES_JS } from "./shell-js-fragments/utilities";

export const SHELL_JS = [
  SHELL_STATE_BOOTSTRAP_JS,
  SHELL_CHAT_RUNS_JS,
  SHELL_ARTIFACT_PANEL_JS,
  SHELL_AGENT_OVERLAYS_JS,
  SHELL_UTILITIES_JS
].join("") + "\n";

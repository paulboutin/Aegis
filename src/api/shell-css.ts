import { SHELL_BASE_NAV_CSS } from "./shell-css-fragments/base-nav";
import { SHELL_DASHBOARD_WORKSPACE_CSS } from "./shell-css-fragments/dashboard-workspace";
import { SHELL_CHAT_RUNS_CSS } from "./shell-css-fragments/chat-runs";
import { SHELL_AGENT_WORKSTREAM_CSS } from "./shell-css-fragments/agent-workstream";
import { SHELL_ARTIFACT_PANEL_CSS } from "./shell-css-fragments/artifact-panel";
import { SHELL_AGENT_OVERLAYS_CSS } from "./shell-css-fragments/agent-overlays";
import { SHELL_COMPOSER_RESPONSIVE_CSS } from "./shell-css-fragments/composer-responsive";
import { SHELL_APPEARANCE_CSS } from "./shell-css-fragments/appearance";

export const SHELL_CSS = [
  SHELL_BASE_NAV_CSS,
  SHELL_DASHBOARD_WORKSPACE_CSS,
  SHELL_CHAT_RUNS_CSS,
  SHELL_AGENT_WORKSTREAM_CSS,
  SHELL_ARTIFACT_PANEL_CSS,
  SHELL_AGENT_OVERLAYS_CSS,
  SHELL_COMPOSER_RESPONSIVE_CSS,
  SHELL_APPEARANCE_CSS
].join("") + "\n";

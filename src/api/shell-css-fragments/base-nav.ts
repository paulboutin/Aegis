export const SHELL_BASE_NAV_CSS = `
:root {
  color-scheme: dark;
  --bg: #090a0c;
  --nav: #0f1217;
  --panel: #141820;
  --panel-2: #1b202b;
  --ink: #d7dee8;
  --ink-strong: #f1f4f8;
  --muted: #929cad;
  --quiet: #626c7a;
  --line: #272f3d;
  --line-strong: #394353;
  --accent: #3ddc97;
  --accent-ink: #04120c;
  --success: #3ddc97;
  --warn: #f7c86a;
  --danger: #ff6b6b;
  --radius: 8px;
  --nav-width: 248px;
  --artifact-width: 440px;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100vh;
  background: var(--bg);
  color: var(--ink);
}

button,
textarea {
  font: inherit;
}

button {
  border: 0;
}

.shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: var(--nav-width) minmax(0, 1fr);
}

.shell.inspector-available {
  grid-template-columns: var(--nav-width) minmax(0, 1fr) 48px;
}

.shell.inspector-open.inspector-pinned {
  grid-template-columns: var(--nav-width) minmax(360px, 1fr) var(--artifact-width);
}

.shell.nav-collapsed {
  --nav-width: 68px;
}

.shell-nav {
  min-height: 100vh;
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: 14px;
  padding: 14px;
  border-right: 1px solid var(--line);
  background: var(--nav);
  overflow: hidden;
}

.brand {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) auto;
  grid-template-rows: 40px auto;
  align-items: center;
  column-gap: 12px;
  row-gap: 8px;
  padding: 0;
}

.shell.nav-collapsed .brand {
  display: grid;
  grid-template-columns: 40px;
  grid-template-rows: 40px 22px 24px;
  justify-items: center;
  row-gap: 7px;
  padding: 0;
}

.brand-mark {
  grid-column: 1;
  grid-row: 1;
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border-radius: var(--radius);
  background: rgba(var(--accent-rgb), 0.08);
  border: 1px solid rgba(var(--accent-rgb), 0.26);
  overflow: hidden;
}

.brand-emblem {
  width: 28px;
  height: 28px;
  background: var(--accent);
  mask: url("/assets/aegis-mark.svg") center / contain no-repeat;
}

h1,
p {
  margin: 0;
}

h1 {
  font-size: 1rem;
}

b,
strong {
  color: var(--ink-strong);
}

.brand-copy {
  grid-column: 2;
  grid-row: 1;
  display: grid;
  align-items: center;
  height: 40px;
  min-width: 0;
}

.brand-copy h1 {
  color: var(--accent);
  line-height: 1;
}

.shell.nav-collapsed .brand-copy {
  display: none;
}

.muted,
.empty-panel {
  color: var(--muted);
}

.brand .nav-toggle {
  grid-column: 3;
  grid-row: 1;
  align-self: center;
  justify-self: end;
  margin-left: 0;
}

.shell.nav-collapsed .brand .nav-toggle {
  grid-column: 1;
  grid-row: 3;
  align-self: center;
  justify-self: center;
}

.brand-status-row {
  grid-column: 1 / 3;
  grid-row: 2;
  justify-self: start;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.nav-server-chip,
.nav-uptime-chip {
  min-height: 24px;
  width: max-content;
  max-width: 100%;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.28);
  font-size: 0.72rem;
  line-height: 1;
}

.nav-server-chip span,
.nav-uptime-chip span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-uptime-chip[hidden] {
  display: none;
}

.shell.nav-collapsed .brand-status-row {
  grid-column: 1;
  grid-row: 2;
  justify-self: center;
  display: flex;
  justify-content: center;
  width: 100%;
}

.shell.nav-collapsed .nav-server-chip {
  min-height: 22px;
  max-width: 52px;
  padding: 0 6px;
  font-size: 0.62rem;
}

.shell.nav-collapsed .nav-server-chip.online {
  border-color: rgba(var(--accent-rgb), 0.36);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.shell.nav-collapsed .nav-server-chip.offline {
  border-color: rgba(245, 158, 11, 0.4);
  color: var(--warn);
  background: rgba(245, 158, 11, 0.08);
}

.server-chip-collapsed-label {
  display: none;
}

.shell.nav-collapsed .nav-server-chip i,
.shell.nav-collapsed .server-chip-expanded-label {
  display: none;
}

.shell.nav-collapsed .server-chip-collapsed-label {
  display: inline;
}

.shell.nav-collapsed .nav-uptime-chip {
  display: none;
}

.shell-nav nav {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
}

.session-nav {
  display: grid;
  gap: 8px;
  align-content: start;
  width: 100%;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  margin-top: 22px;
  padding: 8px 0 12px;
  overflow: auto;
  overscroll-behavior: contain;
}

.session-list {
  display: grid;
  gap: 12px;
  align-content: start;
  min-width: 0;
}

.nav-session-section {
  display: grid;
  gap: 8px;
  align-content: start;
  min-width: 0;
}

.nav-session-section > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 8px;
  color: var(--quiet);
  font-size: 0.68rem;
  font-weight: 750;
  text-transform: uppercase;
}

.nav-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 0;
}

.nav-header-actions .tiny-icon {
  width: 22px;
  height: 22px;
  min-height: 22px;
  padding: 0;
  border-radius: 6px;
  font-size: 0.72rem;
}

.project-group {
  display: grid;
  gap: 4px;
  min-width: 0;
  position: relative;
}

.project-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 24px 24px;
  align-items: center;
  gap: 2px;
  min-width: 0;
}

.project-row.renaming {
  grid-template-columns: 24px minmax(0, 1fr) 24px 24px;
}

.project-button {
  min-height: 36px;
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius);
  color: var(--muted);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.project-row-action,
.project-menu summary,
.session-row-actions button {
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: var(--radius);
  color: var(--quiet);
  background: transparent;
  cursor: pointer;
}

.project-row-action,
.project-menu summary {
  width: 24px;
  height: 24px;
}

.project-row-action,
.project-menu {
  opacity: 0;
}

.project-row:hover .project-row-action,
.project-row .project-row-action.always,
.project-row:hover .project-menu,
.project-row:focus-within .project-row-action,
.project-row:focus-within .project-menu,
.project-menu[open] {
  opacity: 1;
}

.project-row-action:hover,
.project-menu summary:hover,
.session-row-actions button:hover {
  color: var(--ink);
  border-color: var(--line);
  background: var(--panel-2);
}

.project-menu {
  position: relative;
}

.project-menu summary {
  list-style: none;
}

.project-menu summary::-webkit-details-marker {
  display: none;
}

.project-menu-popover {
  position: absolute;
  top: 28px;
  right: 0;
  z-index: 30;
  width: 196px;
  display: grid;
  gap: 2px;
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: #272727;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
}

.project-menu-popover button {
  min-height: 28px;
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  align-items: center;
  gap: 7px;
  padding: 0 7px;
  border-radius: 6px;
  color: var(--ink);
  background: transparent;
  font-size: 0.82rem;
  text-align: left;
  cursor: pointer;
}

.project-menu-popover button:hover {
  background: rgba(255, 255, 255, 0.08);
}

.project-rename-input {
  width: 100%;
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.7);
  outline: none;
}

.project-rename-input:focus {
  border-color: var(--accent);
}

.project-button:hover {
  color: var(--ink);
  background: rgba(255, 255, 255, 0.04);
}

.project-button.active {
  color: var(--ink);
  background: transparent;
}

.project-icon {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  color: var(--muted);
}

.project-copy {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.project-copy b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-copy b {
  font-size: 0.8rem;
  font-weight: 700;
}

.project-copy small {
  min-width: 0;
  color: var(--quiet);
  font-size: 0.68rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-session-list {
  display: grid;
  gap: 3px;
  min-width: 0;
  padding-left: 16px;
  margin-left: 0;
}

.general-session-list {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.session-row {
  position: relative;
  display: block;
  min-width: 0;
  border-radius: var(--radius);
}

.session-button {
  min-height: 34px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 0 10px;
  border-radius: var(--radius);
  color: var(--muted);
  background: transparent;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}

.session-button.has-kind-icon {
  grid-template-columns: auto minmax(0, 1fr) auto;
}

.session-kind-icons {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 18px;
}

.session-kind-icon {
  width: 18px;
  display: inline-grid;
  place-items: center;
  color: var(--accent);
  text-align: center;
  font-size: 0.82rem;
}

.session-kind-icon.project-kind {
  color: var(--muted);
}

.session-kind-icon.run-dot {
  width: 9px;
  height: 9px;
  align-self: center;
  justify-self: center;
  border-radius: 999px;
  background: var(--quiet);
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.04);
}

.session-kind-icon.run-dot.completed {
  background: var(--accent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1);
}

.session-kind-icon.run-dot.failed,
.session-kind-icon.run-dot.canceled {
  background: var(--danger);
  box-shadow: 0 0 0 3px rgba(255, 107, 107, 0.1);
}

.session-kind-icon.run.completed {
  color: var(--accent);
}

.session-kind-icon.run.failed,
.session-kind-icon.run.canceled {
  color: var(--danger);
}

.session-kind-icon.run.running,
.session-kind-icon.run.queued,
.session-kind-icon.run.planning,
.session-kind-icon.run.executing {
  color: var(--warn);
}

.session-row-actions {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.session-row:hover .session-pin-action,
.session-row:focus-within .session-pin-action,
.session-row.pinned .session-pin-action,
.session-row:hover .session-archive-action,
.session-row:focus-within .session-archive-action {
  opacity: 1;
}

.session-row-actions button {
  position: absolute;
  top: 50%;
  width: 24px;
  height: 24px;
  pointer-events: auto;
  opacity: 0;
  transform: translateY(-50%);
  background: rgba(20, 25, 34, 0.92);
}

.session-row .session-pin-action {
  left: 2px;
}

.session-row .session-archive-action {
  right: 2px;
}

.session-row:hover .session-button,
.session-row:focus-within .session-button,
.session-row.pinned .session-button {
  padding-left: 30px;
}

.session-title {
  display: block;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.82rem;
}

.session-button small {
  color: var(--quiet);
  font-size: 0.68rem;
  justify-self: end;
}

.session-button:hover,
.session-button.active {
  color: var(--ink);
  background: var(--panel-2);
}

.session-button.active {
  box-shadow: none;
}

.session-empty {
  padding: 0 10px;
  color: var(--quiet);
  font-size: 0.84rem;
}

.tiny-icon {
  width: 24px;
  height: 24px;
  min-height: 24px;
}

.nav-action-busy {
  color: var(--accent);
  cursor: progress;
}

.shell.nav-collapsed .shell-nav {
  gap: 14px;
  padding: 14px;
}

.shell.nav-collapsed .shell-nav nav {
  align-items: center;
  gap: 12px;
}

.shell.nav-collapsed .session-nav {
  width: 40px;
  padding: 0;
}

.shell.nav-collapsed .session-list {
  display: none;
}

.shell.nav-collapsed .tiny-icon {
  width: 38px;
  height: 38px;
  min-height: 38px;
  border-radius: var(--radius);
}

.nav-button,
.reference-link {
  position: relative;
  min-height: 38px;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 0 12px;
  border-radius: var(--radius);
  color: var(--muted);
  background: transparent;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.settings-nav-button {
  margin-top: auto;
}

.notification-nav-button em {
  min-width: 18px;
  height: 18px;
  display: inline-grid;
  place-items: center;
  margin-left: auto;
  padding: 0 5px;
  border-radius: 999px;
  color: var(--accent-ink);
  background: var(--accent);
  font-size: 0.64rem;
  font-style: normal;
  font-weight: 850;
  line-height: 1;
}

.nav-button i,
.reference-link i {
  width: 18px;
  flex: 0 0 18px;
  text-align: center;
}

.nav-button:hover,
.nav-button.active,
.reference-link:hover {
  color: var(--ink);
  background: var(--panel-2);
}

.nav-button.active {
  box-shadow: none;
}

.shell.nav-collapsed .nav-button,
.shell.nav-collapsed .reference-link {
  width: 40px;
  min-height: 40px;
  justify-content: center;
  margin: 0 auto;
  padding: 0;
}

.shell.nav-collapsed .nav-button span,
.shell.nav-collapsed .nav-button em,
.shell.nav-collapsed .reference-link span {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.shell.nav-collapsed .notification-nav-button em:not([hidden]) {
  position: absolute;
  top: 1px;
  right: 1px;
  width: auto;
  min-width: 16px;
  height: 16px;
  clip: auto;
  overflow: visible;
  padding: 0 4px;
  white-space: normal;
}

.shell.nav-collapsed .nav-button.active {
  background: var(--panel-2);
  box-shadow: none;
}

.reference-link {
  border: 1px solid var(--line);
  justify-content: center;
  font-size: 0.88rem;
}

.workspace {
  min-width: 0;
  height: 100vh;
}

.view {
  display: none;
  height: 100%;
}

.active-view {
  display: grid;
}

#shell-view-chat.active-view {
  grid-template-rows: minmax(0, 1fr) auto;
  position: relative;
}

.settings-view.active-view {
  overflow: auto;
}

.notifications-view.active-view {
  overflow: auto;
}

.automations-view.active-view {
  overflow: auto;
}

.automation-screen {
  min-height: 100%;
  width: 100%;
  padding: 32px;
  box-sizing: border-box;
  background: var(--bg);
}

.automations-screen-panel > .settings-detail-head {
  grid-template-columns: minmax(0, 1fr) auto;
}

.notifications-shell {
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 18px;
  min-height: 100%;
  padding: 32px;
  background: var(--bg);
}

.notifications-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--line);
}

.notifications-header h2,
.notifications-header p,
.notification-group h3,
.notification-group p,
.notification-item p,
.notifications-empty h3,
.notifications-empty p {
  margin: 0;
}

.notifications-header h2 {
  font-size: 1.45rem;
}

.notifications-summary {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.notification-summary-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: var(--panel);
  font-size: 0.78rem;
  cursor: pointer;
}

.notification-summary-pill b {
  color: var(--ink);
}

.notification-summary-pill.active {
  border-color: rgba(255, 255, 255, 0.22);
  color: var(--ink);
  background: rgba(255, 255, 255, 0.08);
}

.notification-summary-pill.attention {
  border-color: rgba(247, 200, 106, 0.38);
  color: var(--warn);
}

.notification-summary-pill.danger {
  border-color: rgba(255, 107, 107, 0.45);
  color: var(--danger);
}

.notification-summary-pill.ready {
  border-color: rgba(var(--accent-rgb), 0.28);
  color: var(--accent);
}

.notifications-feed {
  display: grid;
  gap: 16px;
  align-content: start;
}

.notification-group {
  display: grid;
  gap: 10px;
}

.notification-group > header {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
}

.notification-group > header p {
  color: var(--muted);
  line-height: 1.35;
}

.notification-group > header strong {
  min-width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  font-size: 0.76rem;
}

.notification-group-icon,
.notification-item-icon {
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.notification-group-icon {
  width: 36px;
  height: 36px;
}

.notification-items {
  display: grid;
  gap: 8px;
  overflow: visible;
}

.notification-item {
  position: relative;
  z-index: 0;
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.notification-item:hover,
.notification-item:focus-within {
  z-index: 8;
}

.notification-item.unread {
  background: linear-gradient(90deg, rgba(61, 220, 151, 0.055), transparent 42%), var(--appearance-panel-fill);
  border-color: rgba(61, 220, 151, 0.22);
}

.notification-item.read {
  background: color-mix(in srgb, #11161f var(--appearance-panel-opacity), transparent);
}

.notification-item.read .notification-item-icon,
.notification-item.read .notification-item-main b {
  opacity: 0.72;
}

.notification-item.attention {
  border-color: rgba(247, 200, 106, 0.26);
}

.notification-item.danger {
  border-color: rgba(255, 107, 107, 0.35);
}

.notification-item.unread.danger {
  background: linear-gradient(90deg, rgba(255, 107, 107, 0.095), transparent 42%), var(--appearance-panel-fill);
  border-color: rgba(255, 107, 107, 0.62);
}

.notification-item-main {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) max-content 174px;
  gap: 10px;
  align-items: start;
  width: 100%;
  padding: 0;
  border: 0;
  color: inherit;
  background: transparent;
  text-align: left;
}

button.notification-item-main {
  cursor: pointer;
}

.notification-item.expanded {
  border-color: rgba(61, 220, 151, 0.35);
}

.notification-item.danger.expanded {
  border-color: rgba(255, 107, 107, 0.72);
}

.notification-expand-icon {
  margin-top: 9px;
  color: var(--quiet);
  transition: transform 0.16s ease;
}

.notification-item.expanded .notification-expand-icon {
  transform: rotate(180deg);
}

.notification-item-icon {
  width: 34px;
  height: 34px;
}

.notification-item.danger .notification-item-icon {
  color: var(--muted);
  background: rgba(255, 255, 255, 0.04);
}

.notification-item.attention .notification-item-icon {
  color: var(--muted);
  background: rgba(255, 255, 255, 0.04);
}

.notification-item-main div {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.notification-item-main b,
.notification-item-main small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notification-item-main small,
.notification-item p {
  color: var(--muted);
  line-height: 1.35;
}

.notification-meta-unread {
  color: var(--accent);
}

.notification-description {
  padding-left: 44px;
  padding-right: 0;
}

.notification-timestamp {
  position: relative;
  justify-self: end;
  min-width: 54px;
  color: var(--quiet);
  font-size: 0.74rem;
  line-height: 1.2;
  white-space: nowrap;
  text-align: right;
}

.notification-timestamp:hover,
.notification-timestamp:focus-visible {
  color: var(--ink);
  outline: none;
}

.notification-timestamp[data-notification-tooltip]::after,
.notification-timestamp[data-notification-tooltip]::before {
  position: absolute;
  left: 50%;
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, 4px);
  transition: opacity 0.12s ease, transform 0.12s ease;
  z-index: 100;
}

.notification-timestamp[data-notification-tooltip]::after {
  content: attr(data-notification-tooltip);
  bottom: calc(100% + 8px);
  width: max-content;
  max-width: 220px;
  padding: 5px 7px;
  border: 1px solid var(--line);
  border-radius: 6px;
  color: var(--ink);
  background: #0d1118;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32);
  font-size: 0.72rem;
  line-height: 1;
  white-space: nowrap;
}

.notification-timestamp[data-notification-tooltip]::before {
  content: "";
  bottom: calc(100% + 3px);
  border: 5px solid transparent;
  border-top-color: var(--line);
}

.notification-timestamp[data-notification-tooltip]:hover::after,
.notification-timestamp[data-notification-tooltip]:hover::before,
.notification-timestamp[data-notification-tooltip]:focus-visible::after,
.notification-timestamp[data-notification-tooltip]:focus-visible::before {
  opacity: 1;
  transform: translate(-50%, 0);
}

.notification-details {
  display: grid;
  gap: 4px;
  padding: 10px 0 0 44px;
  border-top: 1px solid var(--line);
}

.notification-thread-details {
  gap: 8px;
}

.notification-thread-row {
  width: 100%;
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: inherit;
  background: rgba(255, 255, 255, 0.02);
  text-align: left;
}

.notification-thread-row.unread {
  border-color: rgba(61, 220, 151, 0.28);
  background: rgba(61, 220, 151, 0.055);
}

.notification-thread-row.read {
  opacity: 0.78;
}

.notification-thread-row.actionable {
  cursor: pointer;
}

.notification-thread-row.actionable:hover {
  border-color: rgba(61, 220, 151, 0.35);
  background: rgba(61, 220, 151, 0.05);
}

.notification-thread-row > span {
  color: var(--muted);
  font-size: 0.75rem;
  text-transform: uppercase;
}

.notification-thread-row div {
  min-width: 0;
}

.notification-thread-row b,
.notification-thread-row small,
.notification-thread-row p {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notification-thread-retry {
  width: max-content;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.025);
  font-size: 0.74rem;
  font-weight: 800;
  cursor: pointer;
}

.notification-thread-retry:hover,
.notification-thread-retry:focus-visible {
  border-color: rgba(61, 220, 151, 0.42);
  color: var(--ink);
  background: rgba(61, 220, 151, 0.08);
  outline: none;
}

.notification-thread-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
}

.notification-file-list {
  display: grid;
  gap: 6px;
  padding-left: 44px;
}

.notification-file-row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  width: 100%;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: inherit;
  background: var(--panel-2);
  text-align: left;
  cursor: pointer;
}

.notification-file-row:hover {
  border-color: rgba(61, 220, 151, 0.35);
}

.notification-file-row span {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  color: var(--accent);
}

.notification-file-row div {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.notification-file-row b,
.notification-file-row small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notification-file-row small {
  color: var(--muted);
}

.notification-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 2px;
  position: absolute;
  top: 13px;
  right: 13px;
  z-index: 9;
  padding: 0;
}

.notification-icon-button {
  position: relative;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  color: var(--muted);
  background: transparent;
  font-size: 0.74rem;
  cursor: pointer;
}

.notification-icon-button:hover,
.notification-icon-button:focus-visible {
  z-index: 10;
}

.notification-icon-button:hover,
.notification-icon-button:focus-visible {
  color: var(--ink);
  background: rgba(255, 255, 255, 0.08);
  outline: none;
}

.notification-icon-button.primary {
  color: var(--muted);
}

.notification-icon-button.danger {
  color: var(--muted);
}

.notification-item.unread.danger .notification-item-icon {
  color: var(--danger);
  background: rgba(255, 107, 107, 0.08);
  border-color: rgba(255, 107, 107, 0.26);
}

.notification-item.unread.attention .notification-item-icon {
  color: var(--warn);
  background: rgba(247, 200, 106, 0.08);
  border-color: rgba(247, 200, 106, 0.26);
}

.notification-item.unread.ready .notification-item-icon {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
  border-color: rgba(var(--accent-rgb), 0.24);
}

.notification-icon-button.expanded i {
  transform: rotate(180deg);
}

.notification-icon-button:disabled {
  opacity: 0.32;
  cursor: default;
}

.notification-icon-button:disabled:hover {
  color: var(--muted);
  background: transparent;
}

.notification-icon-button[data-notification-tooltip]::after,
.notification-icon-button[data-notification-tooltip]::before {
  position: absolute;
  left: 50%;
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, 4px);
  transition: opacity 0.12s ease, transform 0.12s ease;
  z-index: 100;
}

.notification-icon-button[data-notification-tooltip]::after {
  content: attr(data-notification-tooltip);
  bottom: calc(100% + 8px);
  width: max-content;
  max-width: 180px;
  padding: 5px 7px;
  border: 1px solid var(--line);
  border-radius: 6px;
  color: var(--ink);
  background: #0d1118;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32);
  font-size: 0.72rem;
  line-height: 1;
  white-space: nowrap;
}

.notification-icon-button[data-notification-tooltip]::before {
  content: "";
  bottom: calc(100% + 3px);
  border: 5px solid transparent;
  border-top-color: var(--line);
}

.notification-icon-button[data-notification-tooltip]:hover::after,
.notification-icon-button[data-notification-tooltip]:hover::before,
.notification-icon-button[data-notification-tooltip]:focus-visible::after,
.notification-icon-button[data-notification-tooltip]:focus-visible::before {
  opacity: 1;
  transform: translate(-50%, 0);
}

@media (max-width: 900px) {
  .notification-item {
    padding-right: 14px;
    padding-top: 48px;
  }
}

.notifications-empty {
  min-height: 300px;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 10px;
  color: var(--muted);
  text-align: center;
}

.notifications-empty i {
  color: var(--quiet);
  font-size: 1.8rem;
}

.notifications-empty h3 {
  color: var(--ink);
}

.settings-shell {
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 28px;
  min-height: 100%;
  max-width: none;
  width: 100%;
  padding: 32px;
  background: var(--bg);
}

.settings-header {
  display: grid;
  gap: 6px;
}

.settings-header h2 {
  margin: 0;
  font-size: 1.45rem;
  letter-spacing: 0;
}

.settings-category-grid {
  display: grid;
  gap: 30px;
  align-content: start;
}

.settings-category-section {
  display: grid;
  gap: 12px;
  min-width: 0;
}

.settings-category-section-head {
  display: grid;
  gap: 4px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(39, 47, 61, 0.72);
}

.settings-category-section-head h3 {
  margin: 0;
  color: var(--ink);
  font-size: 0.9rem;
  font-weight: 750;
  letter-spacing: 0;
}

.settings-category-section-head p {
  color: var(--quiet);
  font-size: 0.82rem;
  line-height: 1.35;
}

.settings-category-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(270px, 1fr));
  gap: 14px;
  align-content: start;
}

.settings-category-card {
  min-height: 154px;
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 12px;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--appearance-panel-fill);
  text-align: left;
  cursor: pointer;
}

.settings-category-card:hover,
.settings-category-card:focus-visible {
  border-color: var(--line-strong);
  background: var(--appearance-raised-panel-fill);
  outline: none;
}

.settings-category-icon {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  font-size: 1rem;
}

.settings-category-icon i {
  width: 18px;
  display: block;
  line-height: 1;
  text-align: center;
}

.settings-category-copy {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.settings-category-copy b {
  font-size: 0.98rem;
}

.settings-category-copy small {
  color: var(--muted);
  line-height: 1.35;
}

.settings-category-copy em {
  align-self: end;
  color: var(--quiet);
  font-style: normal;
  font-size: 0.76rem;
}

.settings-detail-panel {
  display: grid;
  gap: 22px;
  align-content: start;
  min-width: 0;
}

.settings-loading-panel {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.settings-loading-panel h4 {
  margin: 0 0 6px;
  font-size: 0.96rem;
}

.settings-loading-panel p {
  margin: 0;
  color: var(--muted);
  line-height: 1.4;
}

.settings-detail-head {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) auto;
  align-items: start;
  gap: 14px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--line);
}

.settings-back-button {
  width: 36px;
  height: 36px;
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--panel);
  border: 1px solid var(--line);
  font-size: 1.25rem;
  cursor: pointer;
}

.settings-back-button:hover {
  background: var(--panel-2);
}

.settings-detail-title {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.settings-detail-title p {
  color: var(--quiet);
  font-size: 0.76rem;
  text-transform: uppercase;
  letter-spacing: 0;
}

.settings-detail-title h3 {
  margin: 0;
  font-size: 1.35rem;
  letter-spacing: 0;
}

.settings-detail-title span {
  color: var(--muted);
  line-height: 1.4;
}

.settings-detail-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.settings-save-status {
  color: var(--quiet);
  font-size: 0.76rem;
  white-space: nowrap;
}

.settings-save-status.success {
  color: var(--accent);
}

.settings-save-status.pending {
  color: var(--muted);
}

.settings-save-status.danger {
  color: var(--danger);
}

.settings-save-button {
  min-height: 36px;
  padding: 0 16px;
  border-radius: var(--radius);
  color: var(--accent-ink);
  background: var(--accent);
  font-weight: 750;
  cursor: pointer;
}

.settings-save-button:disabled {
  opacity: 0.45;
  cursor: default;
}

.settings-detail-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 14px;
  align-content: start;
}

.settings-field-row,
.settings-toggle-row,
.settings-field-group {
  min-height: 96px;
  display: grid;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.settings-toggle-row {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}

.settings-field-row span,
.settings-toggle-row span {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.settings-field-row b,
.settings-toggle-row b,
.settings-field-group h4 {
  color: var(--ink);
  font-size: 0.9rem;
}

.settings-field-row b,
.settings-toggle-row b {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.settings-help-link {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  color: var(--quiet);
  text-decoration: none;
}

.settings-help-link:hover,
.settings-help-link:focus-visible {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
  outline: none;
}

.settings-field-row small,
.settings-toggle-row small {
  color: var(--quiet);
  line-height: 1.35;
}

.settings-field-row input,
.settings-field-row select,
.settings-field-row textarea {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45);
  outline: none;
}

.settings-field-row input,
.settings-field-row select {
  height: 38px;
  padding: 0 10px;
}

.settings-field-row textarea {
  resize: vertical;
  min-height: 102px;
  padding: 10px;
  line-height: 1.4;
}

.settings-field-row input:focus,
.settings-field-row select:focus,
.settings-field-row textarea:focus {
  border-color: var(--accent);
}

.settings-field-row textarea.invalid,
.settings-field-row input.invalid,
.settings-field-row select.invalid {
  border-color: rgba(255, 92, 122, 0.75);
  background: rgba(255, 92, 122, 0.08);
}

.settings-toggle-row input[type="checkbox"] {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}

.settings-field-group {
  grid-column: 1 / -1;
}

.settings-field-group > div {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 10px;
}

.qa-settings-form,
.memory-settings-form,
.approvals-settings-form,
.secrets-settings-form,
.automations-settings-form {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.qa-settings-intro,
.memory-settings-intro,
.approvals-settings-intro,
.secrets-settings-intro {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.qa-settings-intro h4,
.qa-settings-intro p,
.memory-settings-intro h4,
.memory-settings-intro p,
.approvals-settings-intro h4,
.approvals-settings-intro p,
.secrets-settings-intro h4,
.secrets-settings-intro p {
  margin: 0;
}

.qa-settings-intro p,
.memory-settings-intro p,
.approvals-settings-intro p,
.secrets-settings-intro p {
  color: var(--muted);
  line-height: 1.35;
}

.approval-process-builder,
.approval-process-list,
.memory-record-management {
  grid-column: 1 / -1;
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.approval-process-builder > header,
.approval-process-list > header {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: flex-start;
}

.approval-process-builder h4,
.approval-process-builder p,
.approval-process-list h4,
.approval-process-list p {
  margin: 0;
}

.approval-process-builder p,
.approval-process-list p {
  color: var(--muted);
  line-height: 1.35;
}

.approval-process-builder-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.approval-process-builder-grid label {
  display: grid;
  gap: 7px;
  color: var(--muted);
  font-size: 0.8rem;
}

.approval-process-builder-grid label.wide {
  grid-column: 1 / -1;
}

.approval-process-builder-grid input,
.approval-process-builder-grid select,
.approval-process-builder-grid textarea {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45);
  outline: none;
}

.approval-process-builder-grid input,
.approval-process-builder-grid select {
  height: 38px;
  padding: 0 10px;
}

.approval-process-builder-grid textarea {
  min-height: 86px;
  resize: vertical;
  padding: 10px;
  line-height: 1.4;
}

.approval-process-actions,
.approval-process-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.approval-process-cards {
  display: grid;
  gap: 10px;
}

.approval-process-card {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.approval-process-card-main {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}

.approval-process-card-main div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.approval-process-card-main b,
.approval-process-card-main small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.approval-process-card-main small,
.approval-process-meta span {
  color: var(--muted);
  font-size: 0.78rem;
}

.approval-process-card-main p {
  color: var(--muted);
  line-height: 1.35;
}

.approval-process-icon {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(247, 200, 106, 0.32);
  border-radius: var(--radius);
  color: var(--warn);
  background: rgba(247, 200, 106, 0.08);
}

.approval-process-list > header strong {
  min-width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  font-size: 0.78rem;
}

.secret-editor-panel,
.secrets-inventory-panel {
  grid-column: 1 / -1;
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.secret-editor-panel > header,
.secrets-inventory-panel > header {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: flex-start;
}

.secret-editor-panel h4,
.secret-editor-panel p,
.secrets-inventory-panel h4,
.secrets-inventory-panel p,
.secret-group h5,
.secret-group p,
.secret-record-card p,
.secret-empty h4,
.secret-empty p {
  margin: 0;
}

.secret-editor-panel p,
.secrets-inventory-panel p,
.secret-group p,
.secret-record-card p,
.secret-empty p {
  color: var(--muted);
  line-height: 1.35;
}

.secret-editor-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.secret-editor-grid label {
  display: grid;
  gap: 7px;
  color: var(--muted);
  font-size: 0.8rem;
}

.secret-editor-grid label.wide {
  grid-column: 1 / -1;
}

.secret-editor-grid input,
.secret-editor-grid select,
.secret-editor-grid textarea,
.secret-filter-bar select {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45);
  outline: none;
}

.secret-editor-grid input,
.secret-editor-grid select,
.secret-filter-bar select {
  height: 38px;
  padding: 0 10px;
}

.secret-editor-grid textarea {
  min-height: 86px;
  resize: vertical;
  padding: 10px;
  line-height: 1.4;
}

.secret-editor-actions,
.secret-inventory-actions,
.secret-filter-bar,
.secret-record-meta,
.secret-record-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.secret-filter-bar > select {
  flex: 0 0 auto;
  width: auto;
  min-width: 150px;
}

.secret-value-control {
  display: flex;
  gap: 8px;
  align-items: center;
  width: 100%;
}

.secret-value-control input {
  flex: 1 1 auto;
  min-width: 0;
}

.secret-value-control > .settings-secondary-button {
  flex: 0 0 auto;
  width: auto;
  min-width: 0;
  min-height: 38px;
  padding: 0 12px;
  white-space: nowrap;
}

.secret-redacted-preview,
.secret-status-message {
  color: var(--quiet);
  font-size: 0.8rem;
}

.secret-status-message {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.secret-group-list,
.secret-record-list {
  display: grid;
  gap: 12px;
}

.secret-group {
  display: grid;
  gap: 10px;
}

.secret-group > header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
}

.secret-group > header strong {
  min-width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  font-size: 0.78rem;
}

.secret-record-card {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.secret-record-card.deleted {
  opacity: 0.68;
}

.secret-record-main {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}

.secret-record-main div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.secret-record-main b,
.secret-record-main small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.secret-record-main small,
.secret-record-meta span {
  color: var(--muted);
  font-size: 0.78rem;
}

.secret-record-icon {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.secret-record-meta span {
  max-width: min(100%, 340px);
  min-width: 0;
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: rgba(9, 10, 12, 0.24);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.secret-preview-chip {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.secret-empty {
  min-height: 180px;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 9px;
  color: var(--muted);
  text-align: center;
}

.secret-empty i {
  color: var(--accent);
  font-size: 1.7rem;
}

.automation-template-gallery,
.automation-editor-panel,
.automation-inventory-panel {
  grid-column: 1 / -1;
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.automation-template-gallery > header,
.automation-editor-panel > header,
.automation-inventory-panel > header {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: flex-start;
}

.active-automation-panel > header {
  align-items: center;
}

.automation-template-gallery > header > div,
.automation-editor-panel > header > div,
.automation-inventory-panel > header > div {
  min-width: 0;
}

.automation-template-gallery h4,
.automation-template-gallery p,
.automation-editor-panel h4,
.automation-editor-panel p,
.automation-inventory-panel h4,
.automation-inventory-panel p,
.automation-record-card p,
.automation-empty h4,
.automation-empty p,
.automation-preview-panel p {
  margin: 0;
}

.automation-template-gallery p,
.automation-editor-panel p,
.automation-inventory-panel p,
.automation-record-card p,
.automation-empty p,
.automation-preview-panel p,
.automation-preview-panel small {
  color: var(--muted);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.automation-template-tabs,
.automation-editor-actions,
.automation-inventory-actions,
.automation-filter-bar,
.automation-record-meta,
.automation-record-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.automation-inventory-actions,
.automation-filter-bar {
  flex-wrap: nowrap;
}

.automation-inventory-actions {
  justify-content: flex-end;
}

.automation-template-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.automation-launcher-grid {
  display: grid;
  grid-template-columns: minmax(280px, 1fr) minmax(320px, 0.8fr);
  gap: 14px;
  align-items: start;
}

.automation-template-schedule-panel {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.automation-template-schedule-panel > header {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}

.automation-template-schedule-panel h4,
.automation-template-schedule-panel p {
  margin: 0;
}

.automation-schedule-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.automation-template-card {
  min-height: 116px;
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.22);
  text-align: left;
  cursor: pointer;
}

.automation-template-card:hover,
.automation-template-card:focus-visible,
.automation-template-card.selected {
  border-color: var(--line-strong);
  background: var(--panel-2);
  outline: none;
}

.automation-template-card b,
.automation-template-card small {
  min-width: 0;
}

.automation-template-card small {
  grid-column: 2;
  color: var(--muted);
  line-height: 1.35;
}

.automation-template-icon,
.automation-record-icon {
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.automation-template-icon {
  width: 36px;
  height: 36px;
}

.automation-editor-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.automation-field {
  display: grid;
  gap: 7px;
  color: var(--muted);
  font-size: 0.8rem;
}

.automation-field.wide {
  grid-column: 1 / -1;
}

.automation-field input,
.automation-field select,
.automation-field textarea,
.automation-filter-bar select {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45);
  outline: none;
}

.automation-field input,
.automation-field select,
.automation-filter-bar select {
  height: 38px;
  padding: 0 10px;
}

.automation-filter-bar select {
  width: 132px;
  min-width: 132px;
  flex: 0 0 132px;
}

.automation-field textarea {
  min-height: 86px;
  resize: vertical;
  padding: 10px;
  line-height: 1.4;
}

.automation-check-row {
  grid-column: 1 / -1;
  min-height: 66px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.automation-check-row span {
  display: grid;
  gap: 4px;
}

.automation-check-row small {
  color: var(--quiet);
}

.automation-check-row input {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}

.automation-status-message {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--quiet);
  background: rgba(9, 10, 12, 0.24);
  font-size: 0.8rem;
}

.automation-record-list {
  display: grid;
  gap: 12px;
}

.automation-record-card {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.automation-record-card.enabled {
  border-color: rgba(61, 220, 151, 0.25);
}

.automation-record-card.paused {
  border-color: rgba(247, 200, 106, 0.28);
}

.automation-record-main {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}

.automation-record-main div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.automation-record-main b,
.automation-record-main small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.automation-record-main small,
.automation-record-meta span {
  color: var(--muted);
  font-size: 0.78rem;
}

.automation-record-icon {
  width: 38px;
  height: 38px;
}

.automation-record-meta span {
  max-width: min(100%, 360px);
  min-width: 0;
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: rgba(9, 10, 12, 0.24);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.automation-record-meta span.ready {
  border-color: rgba(var(--accent-rgb), 0.28);
  color: var(--accent);
}

.automation-record-meta span.danger,
.quiet-button.danger {
  border-color: rgba(255, 107, 107, 0.45);
  color: var(--danger);
}

.automation-preview-panel {
  display: grid;
  gap: 6px;
  padding: 12px;
  border: 1px solid rgba(247, 200, 106, 0.28);
  border-radius: var(--radius);
  background: rgba(247, 200, 106, 0.06);
}

.automation-preview-panel ul {
  margin: 0;
  padding-left: 18px;
  color: var(--warn);
}

.automation-empty {
  min-height: 180px;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 9px;
  color: var(--muted);
  text-align: center;
}

.automation-empty i {
  color: var(--accent);
  font-size: 1.7rem;
}

.audio-settings-form {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.audio-control-panel,
.audio-usage-panel,
.audio-provider-builder,
.audio-sessions-panel {
  grid-column: 1 / -1;
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.audio-control-panel > header,
.audio-usage-panel > header,
.audio-provider-builder > header,
.audio-sessions-panel > header {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: flex-start;
}

.audio-control-panel > header > div,
.audio-usage-panel > header > div,
.audio-provider-builder > header > div,
.audio-sessions-panel > header > div {
  min-width: 0;
}

.audio-control-panel h4,
.audio-control-panel p,
.audio-usage-panel h4,
.audio-usage-panel p,
.audio-provider-builder h4,
.audio-provider-builder p,
.audio-sessions-panel h4,
.audio-sessions-panel p,
.audio-empty h4,
.audio-empty p {
  margin: 0;
}

.audio-control-panel p,
.audio-usage-panel p,
.audio-provider-builder p,
.audio-sessions-panel p,
.audio-empty p {
  color: var(--muted);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.audio-provider-grid,
.audio-usage-grid,
.audio-settings-grid {
  display: grid;
  gap: 10px;
}

.audio-provider-grid {
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
}

.audio-usage-grid,
.audio-settings-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.audio-provider-card {
  min-height: 96px;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.22);
  text-align: left;
  cursor: pointer;
}

.audio-provider-card:hover,
.audio-provider-card:focus-visible,
.audio-provider-card.selected {
  border-color: var(--line-strong);
  background: var(--panel-2);
  outline: none;
}

.audio-provider-card span {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.audio-provider-card img {
  width: 22px;
  height: 22px;
  object-fit: contain;
  display: block;
}

.audio-provider-card b,
.audio-provider-card small,
.audio-session-card b,
.audio-session-card small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audio-provider-card small {
  grid-column: 2;
  color: var(--muted);
}

.audio-field,
.audio-toggle-row {
  display: grid;
  gap: 7px;
  color: var(--muted);
  font-size: 0.8rem;
}

.audio-field input,
.audio-field select {
  width: 100%;
  min-width: 0;
  height: 38px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45);
  outline: none;
}

.audio-toggle-row {
  min-height: 54px;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.audio-toggle-row input {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}

.audio-status-message {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--quiet);
  background: rgba(9, 10, 12, 0.24);
  font-size: 0.8rem;
}

.audio-session-list {
  display: grid;
  gap: 10px;
}

.audio-session-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 10px;
  align-items: center;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.audio-session-card > div {
  min-width: 0;
  display: grid;
  gap: 4px;
}

.audio-session-card small {
  color: var(--muted);
}

.audio-empty {
  min-height: 160px;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 9px;
  color: var(--muted);
  text-align: center;
}

.audio-empty i {
  color: var(--accent);
  font-size: 1.7rem;
}

.qa-settings-validation,
.memory-settings-validation {
  grid-column: 1 / -1;
  padding: 14px;
  border: 1px solid rgba(255, 92, 122, 0.45);
  border-radius: var(--radius);
  color: var(--danger);
  background: rgba(255, 92, 122, 0.08);
}

.qa-settings-validation b,
.memory-settings-validation b {
  display: block;
  margin-bottom: 8px;
}

.qa-settings-validation ul,
.memory-settings-validation ul {
  display: grid;
  gap: 5px;
  margin: 0;
  padding-left: 18px;
}

.qa-settings-form .settings-field-group,
.memory-settings-form .settings-field-group {
  align-content: start;
}

.qa-settings-form .settings-field-group h4,
.memory-settings-form .settings-field-group h4 {
  margin: 0;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.qa-settings-form .settings-field-group .settings-toggle-row,
.qa-settings-form .settings-field-group .settings-field-row,
.memory-settings-form .settings-field-group .settings-toggle-row,
.memory-settings-form .settings-field-group .settings-field-row {
  min-height: 82px;
  padding: 12px;
  background: rgba(9, 10, 12, 0.2);
}

.qa-settings-form .settings-field-group .settings-field-row:has(textarea),
.memory-settings-form .settings-field-group .settings-field-row:has(textarea) {
  grid-column: 1 / -1;
}

@media (max-width: 1040px) {.qa-settings-form,
  .memory-settings-form {
    grid-template-columns: 1fr;
  }
}

.connector-diagnostics {
  display: grid;
  gap: 6px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.28);
}

.connector-diagnostics span {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--ink);
  font-size: 0.78rem;
  font-weight: 750;
}

.connector-diagnostics code {
  overflow-wrap: anywhere;
  color: var(--muted);
}

.connector-error-note {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  padding: 10px 12px;
  border: 1px solid rgba(255, 107, 107, 0.34);
  border-radius: var(--radius);
  color: #ffb4b4;
  background: rgba(255, 107, 107, 0.08);
  font-size: 0.82rem;
  line-height: 1.35;
}

.connector-error-note span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.agent-settings-screen {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 12px;
  min-height: 540px;
  height: calc(100vh - 178px);
  max-height: calc(100vh - 178px);
  overflow: hidden;
}

.agent-settings-layout {
  display: grid;
  grid-template-columns: minmax(460px, 580px) minmax(0, 1fr);
  gap: 14px;
  align-items: stretch;
  min-height: 0;
  height: 100%;
  max-height: 100%;
  overflow: hidden;
}

.models-settings {
  display: grid;
  gap: 14px;
}

.memory-record-management {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.memory-record-management > header,
.memory-record-toolbar,
.memory-record-card footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.memory-record-management h4,
.memory-record-management p {
  margin: 0;
}

.memory-record-management p,
.memory-record-toolbar,
.memory-record-card small,
.memory-record-card footer span {
  color: var(--muted);
}

.memory-record-toolbar label,
.memory-record-editor label {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.memory-record-toolbar span,
.memory-record-editor span {
  color: var(--quiet);
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
}

.memory-record-toolbar select,
.memory-record-editor input,
.memory-record-editor select,
.memory-record-editor textarea {
  width: 100%;
  min-width: 0;
  min-height: 38px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: #0d1118;
}

.planner-settings-status,
.planner-retrieval-state {
  grid-column: 1 / -1;
}

.planner-retrieval-state {
  display: grid;
  gap: 6px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.planner-retrieval-state span {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
  font-size: 0.82rem;
  font-weight: 800;
}

.planner-retrieval-state p,
.planner-retrieval-state small {
  margin: 0;
  color: var(--muted);
  font-size: 0.78rem;
  line-height: 1.4;
}

.planner-retrieval-state.running span {
  color: var(--accent);
}

.planner-retrieval-state.starting span,
.planner-retrieval-state.unknown span {
  color: var(--warning);
}

.planner-retrieval-state.unconfigured span,
.planner-retrieval-state.unreachable span {
  color: var(--danger);
}

.memory-record-editor textarea {
  min-height: 78px;
  padding: 9px 10px;
  resize: vertical;
}

.memory-record-editor {
  display: grid;
  grid-template-columns: minmax(130px, 0.6fr) minmax(130px, 0.6fr) minmax(220px, 1.5fr) minmax(160px, 0.8fr) auto;
  gap: 10px;
  align-items: end;
}

.memory-record-editor .wide {
  min-width: 0;
}

.memory-record-list {
  display: grid;
  gap: 8px;
}

.memory-record-empty {
  padding: 18px;
  border: 1px dashed var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.18);
}

.memory-record-card {
  min-width: 0;
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.memory-record-card p {
  color: var(--ink);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.planner-source-account-card {
  gap: 10px;
}

.planner-source-account-card > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.planner-source-account-card > header > div,
.planner-source-row > div {
  min-width: 0;
  display: grid;
  gap: 3px;
}

.planner-source-account-card > header b,
.planner-source-row b {
  color: var(--ink);
}

.planner-source-account-card > header small,
.planner-source-row small {
  color: var(--quiet);
}

.planner-source-row-list {
  display: grid;
  gap: 7px;
}

.planner-source-row {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: start;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.025);
}

.planner-source-row.needs-reconnect {
  border-color: rgba(251, 191, 36, 0.28);
  background: rgba(251, 191, 36, 0.04);
}

.planner-source-row-icon {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.planner-source-row.needs-reconnect .planner-source-row-icon {
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.08);
}

.planner-source-row p {
  margin: 4px 0 0;
  color: var(--ink);
  font-size: 0.82rem;
  line-height: 1.3;
}

.planner-source-row .planner-source-action {
  justify-self: end;
}

.planner-source-metadata-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.planner-source-metadata-chips span {
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 4px 7px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.76rem;
}

.memory-record-card footer div {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.models-settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(360px, 0.9fr);
  gap: 14px;
  align-items: start;
}

.models-settings-card {
  min-width: 0;
  display: grid;
  gap: 14px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.models-settings-card header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.models-settings-card h4,
.models-settings-card p {
  margin: 0;
}

.models-settings-card p,
.models-provider-row small,
.models-provider-row em,
.models-registration-note {
  color: var(--muted);
}

.models-provider-list {
  display: grid;
  gap: 8px;
}

.models-provider-row {
  min-width: 0;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: start;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.models-provider-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.models-provider-row div {
  min-width: 0;
  display: grid;
  gap: 4px;
}

.models-provider-row b,
.models-provider-row small,
.models-provider-row em {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.models-provider-row small,
.models-provider-row em {
  font-size: 0.74rem;
  font-style: normal;
}

.models-provider-status {
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--quiet);
  background: rgba(255, 255, 255, 0.06);
  font-size: 0.68rem;
  font-weight: 850;
}

.models-provider-status.ready {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
}

.models-registration-form {
  display: grid;
  gap: 10px;
}

.models-registration-form label {
  display: grid;
  gap: 6px;
}

.models-registration-form label > span {
  color: var(--quiet);
  font-size: 0.72rem;
  font-weight: 850;
  text-transform: uppercase;
}

.models-registration-form input,
.models-registration-form select,
.models-routing-form input,
.models-routing-form select {
  width: 100%;
  min-height: 38px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: #0d1118;
}

.models-registration-note {
  line-height: 1.35;
}

.models-routing-actions {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 1040px) {.models-settings-grid {
    grid-template-columns: 1fr;
  }
}

.agent-settings-list-panel,
.agent-settings-editor-panel {
  min-width: 0;
  min-height: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.agent-settings-list-panel {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  height: 100%;
  overflow: hidden;
}

.agent-settings-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border-bottom: 1px solid var(--line);
}

.agent-settings-toolbar h4,
.agent-settings-toolbar p,
.agent-settings-profile-groups h5,
.agent-settings-editor-head p,
.agent-settings-editor-head h4,
.agent-settings-editor-head span {
  margin: 0;
}

.agent-settings-toolbar p,
.agent-settings-profile-copy small,
.agent-settings-profile-copy em,
.agent-settings-editor-head span {
  color: var(--muted);
}

.agent-settings-profile-copy .agent-settings-usage.active {
  color: #8ff0bf;
}

.agent-settings-profile-copy .agent-settings-usage.warning {
  color: #fbbf24;
}

.agent-settings-list-tools {
  display: grid;
  gap: 9px;
  padding: 10px;
  border-bottom: 1px solid var(--line);
  background: rgba(13, 17, 24, 0.72);
}

.agent-settings-search {
  width: 100%;
  min-width: 0;
  height: 38px;
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--quiet);
  background: #0d1118;
}

.agent-settings-search input {
  min-width: 0;
  border: 0;
  color: var(--ink);
  background: transparent;
  outline: none;
}

.agent-settings-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: end;
  min-width: 0;
}

.agent-settings-filter {
  flex: 1 1 132px;
  display: grid;
  gap: 4px;
  min-width: 0;
  max-width: 180px;
}

.agent-settings-filter span {
  color: var(--quiet);
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  overflow-wrap: anywhere;
  white-space: normal;
}

.agent-settings-filter select {
  width: 100%;
  min-width: 0;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: #0d1118;
}

.agent-settings-filter-reset {
  width: 38px;
  height: 36px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: #0d1118;
  cursor: pointer;
}

.agent-settings-filter-reset:hover {
  border-color: rgba(61, 220, 151, 0.34);
  color: var(--ink);
  background: rgba(61, 220, 151, 0.08);
}

.agent-settings-count {
  margin: 0;
  color: var(--quiet);
  font-size: 0.74rem;
}

.agent-settings-list-results {
  min-height: 0;
  overflow: auto;
  padding: 10px;
  overscroll-behavior: contain;
}

.agent-settings-profile-groups {
  display: grid;
  gap: 14px;
}

.agent-settings-profile-groups section {
  display: grid;
  gap: 8px;
}

.agent-settings-profile-groups h5 {
  position: sticky;
  top: -10px;
  z-index: 1;
  padding: 9px 4px 7px;
  background: var(--panel);
  color: var(--quiet);
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.agent-settings-profile-card {
  width: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 10px;
  border: 1px solid transparent;
  border-radius: var(--radius);
  color: var(--ink);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.agent-settings-profile-card:hover,
.agent-settings-profile-card.active {
  border-color: var(--line);
  background: rgba(255, 255, 255, 0.04);
}

.agent-settings-profile-card.active {
  border-color: rgba(61, 220, 151, 0.34);
  background: rgba(61, 220, 151, 0.08);
}

.agent-settings-avatar {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.agent-settings-avatar.large {
  width: 52px;
  height: 52px;
  font-size: 1.2rem;
}

.agent-settings-profile-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.agent-settings-profile-copy b,
.agent-settings-profile-copy small,
.agent-settings-profile-copy em {
  overflow-wrap: anywhere;
  white-space: normal;
}

.agent-settings-profile-copy b {
  font-size: 0.9rem;
}

.agent-settings-profile-copy small,
.agent-settings-profile-copy em {
  font-size: 0.74rem;
}

.agent-settings-source {
  align-self: start;
  max-width: 110px;
  padding: 2px 7px;
  border-radius: 999px;
  color: var(--quiet);
  background: rgba(255, 255, 255, 0.05);
  font-size: 0.68rem;
  font-weight: 800;
  overflow-wrap: anywhere;
  white-space: normal;
}

.agent-settings-source.user {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.09);
}

.agent-settings-editor-panel {
  height: 100%;
  overflow: auto;
  padding: 16px;
  overscroll-behavior: contain;
}

.agent-settings-profile-form {
  display: grid;
  gap: 16px;
}

.agent-settings-editor-head {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.agent-settings-editor-head p {
  color: var(--quiet);
  font-size: 0.76rem;
  text-transform: uppercase;
}

.agent-settings-editor-head h4 {
  font-size: 1.12rem;
}

.agent-settings-field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.agent-settings-field-grid .settings-field {
  min-width: 0;
}

.agent-settings-field-grid .settings-field.wide {
  grid-column: 1 / -1;
}

.agent-settings-profile-form .settings-field {
  padding: 0;
  border: 0;
  background: transparent;
}

.agent-settings-profile-form .settings-field-head {
  margin-bottom: 7px;
}

.agent-settings-profile-form input,
.agent-settings-profile-form select,
.agent-settings-profile-form textarea {
  width: 100%;
  min-height: 38px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: #0d1118;
}

.agent-settings-profile-form textarea {
  min-height: 92px;
  padding: 10px;
  resize: vertical;
}

.agent-settings-readonly-field {
  min-height: 38px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.03);
}

.agent-settings-readonly-field strong,
.agent-settings-readonly-field small {
  display: block;
}

.agent-settings-readonly-field small {
  margin-top: 3px;
  color: var(--muted);
  line-height: 1.35;
}

.agent-settings-usage-note {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(13, 17, 24, 0.72);
}

.agent-settings-usage-note i {
  margin-top: 2px;
  color: var(--muted);
}

.agent-settings-usage-note span {
  display: grid;
  gap: 4px;
}

.agent-settings-usage-note b {
  color: var(--ink);
  font-size: 0.82rem;
}

.agent-settings-usage-note small {
  color: var(--muted);
  font-size: 0.76rem;
  line-height: 1.35;
}

.agent-settings-usage-note.active {
  border-color: rgba(80, 210, 139, 0.35);
  background: rgba(80, 210, 139, 0.08);
}

.agent-settings-usage-note.active i {
  color: #8ff0bf;
}

.agent-settings-usage-note.warning {
  border-color: rgba(251, 191, 36, 0.34);
  background: rgba(251, 191, 36, 0.08);
}

.agent-settings-usage-note.warning i {
  color: #fbbf24;
}

.agent-settings-delete-note {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(13, 17, 24, 0.72);
}

.agent-settings-delete-note i {
  margin-top: 2px;
  color: var(--muted);
}

.agent-settings-delete-note span {
  display: grid;
  gap: 4px;
}

.agent-settings-delete-note b {
  color: var(--ink);
  font-size: 0.82rem;
}

.agent-settings-delete-note small {
  color: var(--muted);
  font-size: 0.76rem;
  line-height: 1.35;
}

.agent-settings-delete-note.warning {
  border-color: rgba(251, 191, 36, 0.34);
  background: rgba(251, 191, 36, 0.08);
}

.agent-settings-delete-note.warning i {
  color: #fbbf24;
}

.agent-settings-delete-note.protected {
  border-color: rgba(148, 163, 184, 0.28);
}

.agent-delete-overlay {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(4, 6, 10, 0.64);
  backdrop-filter: blur(8px);
}

.agent-delete-dialog {
  width: min(560px, 100%);
  display: grid;
  gap: 16px;
  padding: 18px;
  border: 1px solid rgba(251, 191, 36, 0.34);
  border-radius: var(--radius);
  background: var(--panel);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.4);
}

.agent-delete-dialog header {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.agent-delete-dialog header > span {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: var(--radius);
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.1);
}

.agent-delete-dialog h4,
.agent-delete-dialog p {
  margin: 0;
}

.agent-delete-dialog h4 {
  color: var(--ink);
  font-size: 1rem;
}

.agent-delete-dialog p {
  color: var(--muted);
  font-size: 0.84rem;
  line-height: 1.45;
}

.agent-delete-dialog footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}

.agent-settings-editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.agent-settings-empty {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 14px;
  border: 1px dashed var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.2);
}

.agent-operations-panel {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.agent-operations-panel h4,
.agent-operations-panel h5,
.agent-operations-panel p {
  margin: 0;
}

.agent-operations-panel p,
.agent-operations-row small,
.agent-operations-metrics small {
  color: var(--muted);
}

.agent-operations-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.agent-operations-metrics article,
.agent-operations-row {
  min-width: 0;
  display: grid;
  gap: 3px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.agent-operations-metrics article {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
}

.agent-operations-metrics article b {
  min-width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.agent-operations-lists {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.agent-operations-lists section {
  display: grid;
  gap: 7px;
  min-width: 0;
}

.agent-operations-lists h5 {
  color: var(--quiet);
  font-size: 0.74rem;
  text-transform: uppercase;
}

.agent-operations-row b,
.agent-operations-row small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 980px) {.agent-settings-screen,
  .agent-settings-layout {
    height: auto;
    min-height: 0;
    max-height: none;
    overflow: visible;
  }

  .agent-settings-layout,
  .agent-settings-field-grid,
  .agent-operations-metrics,
  .agent-operations-lists,
  .memory-record-editor {
    grid-template-columns: 1fr;
  }
  .agent-settings-list-panel,
  .agent-settings-editor-panel {
    height: auto;
    max-height: none;
  }
}

.capability-settings {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  gap: 14px;
  height: calc(100vh - 178px);
  min-height: 540px;
  max-height: calc(100vh - 178px);
}

.capability-settings-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
}

.capability-settings-tabs,
.capability-settings-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.capability-settings-tabs button {
  min-height: 38px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: var(--panel);
  cursor: pointer;
}

.capability-settings-tabs button.active,
.capability-settings-tabs button:hover {
  border-color: rgba(61, 220, 151, 0.34);
  color: var(--ink);
  background: rgba(61, 220, 151, 0.08);
}

.capability-settings-tabs em {
  min-width: 22px;
  padding: 2px 6px;
  border-radius: 999px;
  color: var(--quiet);
  background: rgba(255, 255, 255, 0.06);
  font-size: 0.72rem;
  font-style: normal;
  text-align: center;
}

.capability-settings-search {
  width: 100%;
  min-width: 0;
  height: 38px;
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--quiet);
  background: #0d1118;
}

.capability-settings-search input {
  min-width: 0;
  border: 0;
  color: var(--ink);
  background: transparent;
  outline: none;
}

.capability-settings-layout {
  display: grid;
  grid-template-columns: minmax(460px, 580px) minmax(0, 1fr);
  gap: 14px;
  align-items: stretch;
  min-height: 0;
  height: 100%;
  overflow: hidden;
}

.capability-settings-list,
.capability-settings-detail {
  min-width: 0;
  min-height: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.capability-settings-list {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
  max-height: none;
  overflow: hidden;
  padding: 0;
  overscroll-behavior: contain;
}

.capability-settings-detail {
  height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
}

.capability-settings-list-inner {
  display: grid;
  gap: 14px;
}

.capability-settings-list-tools {
  display: grid;
  gap: 9px;
  padding: 10px;
  border-bottom: 1px solid var(--line);
  background: rgba(13, 17, 24, 0.72);
}

.capability-settings-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: end;
  min-width: 0;
}

.capability-settings-filter {
  flex: 1 1 132px;
  display: grid;
  gap: 4px;
  min-width: 0;
  max-width: 180px;
}

.capability-settings-filter span {
  color: var(--quiet);
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  overflow-wrap: anywhere;
  white-space: normal;
}

.capability-settings-filter select {
  width: 100%;
  min-width: 0;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: #0d1118;
}

.capability-settings-filter-reset {
  width: 38px;
  height: 36px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: #0d1118;
  cursor: pointer;
}

.capability-settings-filter-reset:hover {
  border-color: rgba(61, 220, 151, 0.34);
  color: var(--ink);
  background: rgba(61, 220, 151, 0.08);
}

.capability-settings-count {
  margin: 0;
  color: var(--quiet);
  font-size: 0.74rem;
}

.capability-settings-list-results {
  min-height: 0;
  overflow: auto;
  padding: 0 10px 10px;
  overscroll-behavior: contain;
}

.capability-settings-context {
  max-width: 980px;
  margin: 0;
  color: var(--muted);
  line-height: 1.35;
}

.capability-settings-group {
  display: grid;
  gap: 8px;
}

.capability-settings-group header {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 4px 7px;
  color: var(--quiet);
  background: var(--panel);
  font-size: 0.74rem;
  font-weight: 850;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.capability-settings-group header em {
  min-width: 22px;
  padding: 2px 7px;
  border-radius: 999px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
  font-style: normal;
  text-align: center;
}

.capability-settings-item {
  width: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 10px;
  border: 1px solid transparent;
  border-radius: var(--radius);
  color: var(--ink);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.capability-settings-item:hover,
.capability-settings-item.active {
  border-color: var(--line);
  background: rgba(255, 255, 255, 0.04);
}

.capability-settings-item.active {
  border-color: rgba(61, 220, 151, 0.34);
  background: rgba(61, 220, 151, 0.08);
}

.capability-settings-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.capability-settings-icon.large {
  width: 54px;
  height: 54px;
  font-size: 1.2rem;
}

.capability-settings-copy {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.capability-settings-copy b,
.capability-settings-copy small,
.capability-settings-copy em {
  overflow-wrap: anywhere;
  white-space: normal;
}

.capability-settings-copy b {
  font-size: 0.9rem;
}

.capability-settings-copy small,
.capability-settings-copy em {
  color: var(--muted);
  font-size: 0.74rem;
  font-style: normal;
}

.capability-settings-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.capability-settings-badges span {
  max-width: 100%;
  overflow-wrap: anywhere;
  padding: 2px 7px;
  border-radius: 999px;
  color: var(--quiet);
  background: rgba(255, 255, 255, 0.06);
  font-size: 0.68rem;
  white-space: normal;
}

.capability-settings-detail {
  padding: 16px;
}

.skill-builder-panel {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: start center;
  min-width: 0;
  min-height: 0;
  padding: 24px 24px 24px calc(var(--nav-width) + 24px);
  background: rgba(4, 6, 10, 0.64);
  backdrop-filter: blur(8px);
  overflow: auto;
}

.skill-builder-panel form {
  display: grid;
  gap: 14px;
  width: min(900px, 100%);
  max-height: calc(100vh - 48px);
  margin: 0;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.4);
  align-content: start;
  overflow: auto;
  overscroll-behavior: contain;
}

.skill-builder-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: flex-start;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}

.skill-builder-head p,
.skill-builder-head h4,
.skill-builder-head span {
  margin: 0;
}

.skill-builder-head p {
  color: var(--quiet);
  font-size: 0.74rem;
  text-transform: uppercase;
}

.skill-builder-head h4 {
  font-size: 1rem;
}

.skill-builder-head span {
  color: var(--muted);
  line-height: 1.35;
}

.skill-builder-advanced {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 10px;
  background: rgba(9, 10, 12, 0.22);
}

.skill-builder-advanced summary {
  color: var(--ink);
  cursor: pointer;
  font-size: 0.86rem;
  font-weight: 650;
}

.skill-builder-advanced[open] summary {
  margin-bottom: 10px;
}

.skill-builder-panel .agent-settings-field-grid {
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 10px;
}

.skill-builder-panel .settings-field {
  min-width: 0;
}

.skill-builder-panel .settings-field-head {
  margin-bottom: 6px;
}

.skill-builder-panel input,
.skill-builder-panel select,
.skill-builder-panel textarea {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: #0d1118;
  outline: none;
}

.skill-builder-panel input,
.skill-builder-panel select {
  min-height: 38px;
  padding: 0 10px;
}

.skill-builder-panel textarea {
  min-height: 88px;
  padding: 10px;
  line-height: 1.4;
  resize: vertical;
}

.skill-builder-panel input:focus,
.skill-builder-panel select:focus,
.skill-builder-panel textarea:focus {
  border-color: var(--accent);
}

.capability-detail-body {
  display: grid;
  gap: 14px;
}

.capability-detail-head {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.capability-detail-actions {
  display: flex;
  justify-content: flex-end;
  min-width: max-content;
}

.capability-detail-head p,
.capability-detail-head h4,
.capability-detail-head span {
  margin: 0;
}

.capability-detail-head p {
  color: var(--quiet);
  font-size: 0.76rem;
  text-transform: uppercase;
}

.capability-detail-head h4 {
  font-size: 1.12rem;
}

.capability-detail-head span,
.capability-detail-section p,
.capability-detail-section li {
  color: var(--muted);
  line-height: 1.35;
}

.capability-detail-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.capability-detail-metrics span {
  display: grid;
  gap: 4px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.capability-detail-metrics small {
  color: var(--quiet);
  font-size: 0.72rem;
}

.capability-detail-metrics b {
  overflow: hidden;
  color: var(--ink);
  font-size: 0.84rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.capability-detail-section {
  display: grid;
  gap: 8px;
}

.capability-detail-section h5 {
  margin: 0;
  color: var(--ink);
  font-size: 0.86rem;
}

.capability-token-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.capability-token-list span {
  max-width: 100%;
  overflow: hidden;
  padding: 4px 8px;
  border-radius: 999px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
  font-size: 0.74rem;
  text-overflow: ellipsis;
}

.capability-detail-section ul {
  display: grid;
  gap: 6px;
  margin: 0;
  padding-left: 18px;
}

.capability-settings-empty {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 14px;
  color: var(--muted);
}

@media (max-width: 1040px) {.capability-settings-toolbar,
  .capability-settings-layout,
  .capability-detail-metrics {
    grid-template-columns: 1fr;
  }

  .capability-settings {
    height: auto;
    min-height: 0;
    max-height: none;
  }

  .capability-settings-list,
  .capability-settings-detail {
    height: auto;
    max-height: none;
  }

  .capability-settings-actions {
    justify-content: flex-start;
  }

  .skill-builder-panel {
    inset: 16px;
  }

  .capability-detail-head {
    grid-template-columns: 54px minmax(0, 1fr);
  }

  .capability-detail-actions {
    grid-column: 1 / -1;
    justify-content: flex-start;
  }
}

.connector-catalog {
  display: grid;
  gap: 18px;
}

.connector-catalog-section {
  display: grid;
  gap: 12px;
}

.connector-catalog-section-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 14px;
  align-items: end;
}

.connector-catalog-section h4,
.connector-catalog-section p {
  margin: 0;
}

.connector-catalog-section p {
  color: var(--muted);
  line-height: 1.35;
}

.connector-catalog-tools {
  display: flex;
  align-items: end;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.connector-catalog-search {
  width: min(280px, 34vw);
  min-width: 180px;
  height: 36px;
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.32);
  color: var(--muted);
}

.connector-catalog-search:focus-within {
  border-color: var(--line-strong);
  background: var(--panel);
}

.connector-catalog-search input {
  min-width: 0;
  border: 0;
  outline: 0;
  color: var(--ink);
  background: transparent;
  font: inherit;
}

.connector-catalog-tools select {
  height: 36px;
  min-width: 156px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--panel);
  padding: 0 10px;
  font: inherit;
}

.connector-catalog-filter-reset {
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.32);
}

.connector-catalog-filter-reset:not(:disabled):hover {
  color: var(--ink);
  background: var(--panel-2);
}

.connector-catalog-filter-reset:disabled {
  opacity: 0.45;
}

.connector-catalog-count {
  min-width: 74px;
  color: var(--quiet);
  font-size: 0.78rem;
  font-weight: 700;
  text-align: right;
}

.connector-catalog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: 10px;
}

.connector-catalog-item {
  min-width: 0;
  min-height: 92px;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--appearance-panel-fill);
  text-align: left;
  cursor: pointer;
}

.connector-catalog-item:hover:not(:disabled) {
  border-color: var(--line-strong);
  background: var(--panel-2);
}

.connector-catalog-item.configured {
  border-color: rgba(61, 220, 151, 0.28);
}

.connector-catalog-item:disabled {
  cursor: default;
  opacity: 0.72;
}

.connector-catalog-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.connector-catalog-copy b {
  font-size: 0.94rem;
}

.connector-catalog-copy small {
  color: var(--muted);
  line-height: 1.35;
}

.connector-catalog-empty,
.connector-placeholder {
  display: grid;
  gap: 12px;
}

.connector-catalog-empty {
  padding: 16px;
  border: 1px dashed var(--line);
  border-radius: var(--radius);
  color: var(--quiet);
  background: rgba(9, 10, 12, 0.2);
}

.connector-settings-card {
  gap: 16px;
  grid-column: auto;
}

.connectors-settings-form {
  grid-template-columns: minmax(0, 1fr) minmax(380px, 520px);
  align-items: start;
}

.connectors-settings-form > .connector-settings-card {
  grid-column: 1;
}

.connectors-settings-form > .connector-guide-panel {
  grid-column: 2;
}

.connector-settings-card p {
  margin: 0;
  color: var(--quiet);
  line-height: 1.4;
}

.connector-settings-header {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: start;
}

.connector-settings-header h4 {
  margin: 0 0 5px;
}

.connector-product-mark {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: #ea4335;
  background: rgba(234, 67, 53, 0.1);
}

.connector-product-mark img {
  width: 28px;
  height: 28px;
  object-fit: contain;
}

.connector-product-mark.gmail img {
  width: 30px;
  height: 24px;
}

.connector-product-mark.google,
.connector-product-mark.google-drive {
  color: #4285f4;
  background: rgba(66, 133, 244, 0.12);
}

.connector-product-mark.google-meet {
  color: #00ac47;
  background: rgba(0, 172, 71, 0.12);
}

.connector-product-mark.google-meet img {
  width: 34px;
  height: 34px;
}

.connector-product-mark.gmail {
  color: #ea4335;
  background: rgba(234, 67, 53, 0.1);
}

.connector-product-mark.slack {
  color: #e01e5a;
  background: rgba(224, 30, 90, 0.12);
}

.connector-product-mark.github,
.connector-product-mark.notion,
.connector-product-mark.apple-developer {
  color: var(--ink);
  background: rgba(255, 255, 255, 0.08);
}

.connector-product-mark.apple-developer img {
  width: 24px;
  height: 28px;
}

.connector-product-mark.jira,
.connector-product-mark.microsoft,
.connector-product-mark.linear {
  color: #2684ff;
  background: rgba(38, 132, 255, 0.12);
}

.connector-product-mark.excel {
  color: #217346;
  background: rgba(33, 115, 70, 0.14);
}

.connector-product-mark.telegram {
  color: #2aabee;
  background: rgba(42, 171, 238, 0.14);
}

.connector-product-mark.discord {
  color: #5865f2;
  background: rgba(88, 101, 242, 0.14);
}

.connector-product-mark.plaid {
  color: #111827;
  background: rgba(255, 255, 255, 0.9);
}

.connector-product-mark.plaid img {
  width: 30px;
  height: 30px;
}

.connector-product-mark.youtube {
  color: #fff;
  border-color: #ff0000;
  border-radius: 8px;
  background: #ff0000;
}

.connector-product-mark.youtube img {
  width: 28px;
  height: 20px;
}

.connector-product-mark.facebook {
  color: #fff;
  border-color: #1877f2;
  border-radius: 999px;
  background: #1877f2;
}

.connector-product-mark.facebook img {
  width: 18px;
  height: 28px;
}

.connector-product-mark.linkedin {
  color: #fff;
  border-color: #0a66c2;
  border-radius: 8px;
  background: #0a66c2;
}

.connector-product-mark.linkedin img {
  width: 24px;
  height: 24px;
}

.connector-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: rgba(9, 10, 12, 0.35);
  font-size: 0.76rem;
  font-weight: 750;
  white-space: nowrap;
}

.connector-status-pill.is-ready {
  border-color: rgba(var(--accent-rgb), 0.45);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.connector-status-pill.is-needed {
  border-color: rgba(247, 200, 106, 0.45);
  color: var(--warn);
  background: rgba(247, 200, 106, 0.08);
}

.connector-authorization-grid,
.connector-credential-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  align-items: stretch;
}

.connector-authorization-grid .settings-field-row,
.connector-credential-grid .settings-field-row {
  min-height: 136px;
  height: 100%;
  align-content: start;
  grid-template-rows: minmax(72px, auto) 38px minmax(0, auto);
}

.connector-authorization-grid .settings-field-row > span,
.connector-credential-grid .settings-field-row > span {
  min-height: 72px;
  align-content: start;
}

.connector-credential-source-field {
  grid-column: 1 / -1;
}

.connector-app-summary {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid rgba(61, 220, 151, 0.3);
  border-radius: var(--radius);
  background: rgba(61, 220, 151, 0.06);
}

.connector-app-summary header {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.connector-app-summary header > i {
  margin-top: 2px;
  color: var(--accent);
}

.connector-app-summary header div,
.connector-app-summary span {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.connector-app-summary b {
  color: var(--ink);
  font-size: 0.82rem;
}

.connector-app-summary small,
.connector-save-hint {
  color: var(--quiet);
  font-size: 0.76rem;
  line-height: 1.35;
}

.connector-app-summary > div {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.connector-app-summary span {
  padding: 8px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.connector-app-summary span small {
  overflow-wrap: anywhere;
}

.settings-error-text {
  margin: 0;
  color: #fca5a5;
  font-size: 0.78rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.settings-field-row > .settings-secret-helper {
  color: var(--quiet);
  font-size: 0.78rem;
  line-height: 1.35;
}

.settings-field-row > .settings-secret-helper .settings-inline-link-button {
  color: var(--accent);
  font-size: inherit;
  font-weight: 750;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 2px;
}

@supports (grid-template-rows: subgrid) {
  .connector-authorization-grid,
  .connector-credential-grid {
    grid-auto-rows: auto;
  }

  .connector-authorization-grid .settings-field-row,
  .connector-credential-grid .settings-field-row {
    grid-row: span 3;
    grid-template-rows: subgrid;
  }

  .connector-authorization-grid .settings-field-row > span,
  .connector-credential-grid .settings-field-row > span {
    min-height: 0;
  }
}

.connector-readonly-field {
  min-height: 112px;
}

.connector-scopes-field {
  min-height: 112px;
  min-width: 0;
  overflow: visible;
}

.connector-copy-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 38px;
  gap: 8px;
  align-items: center;
}

.connector-copy-row input[readonly] {
  color: var(--muted);
  cursor: text;
}

.connector-copy-row button {
  height: 38px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--panel-2);
  cursor: pointer;
}

.connector-copy-row button:hover,
.connector-copy-row button.copied {
  border-color: rgba(var(--accent-rgb), 0.5);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.connector-scope-checklist div {
  min-width: 0;
  max-height: 310px;
  overflow: auto;
}

.connector-scope-checklist {
  width: 100%;
  min-width: 0;
  max-width: 100%;
}

.connector-scope-checklist summary {
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
}

.connector-scope-checklist label {
  align-items: flex-start;
  min-width: 0;
}

.connector-scope-checklist label span {
  display: grid;
  gap: 2px;
  min-width: 0;
  white-space: normal;
}

.connector-scope-checklist label b {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--ink);
  font-size: 0.78rem;
}

.connector-scope-checklist label small {
  color: var(--quiet);
  font-size: 0.72rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.connector-action-row {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}

.connector-check-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(4, 6, 10, 0.64);
  backdrop-filter: blur(8px);
}

.connector-check-dialog {
  width: min(520px, 100%);
  display: grid;
  gap: 16px;
  padding: 18px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--panel);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.4);
}

.connector-check-dialog header,
.connector-check-dialog footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.connector-check-status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--ink);
  background: var(--panel-2);
  font-size: 0.78rem;
  font-weight: 800;
}

.connector-check-status.passed {
  color: #8ff0bf;
  border-color: rgba(80, 210, 139, 0.35);
  background: rgba(80, 210, 139, 0.1);
}

.connector-check-status.failed {
  color: #ffb4b4;
  border-color: rgba(255, 107, 107, 0.34);
  background: rgba(255, 107, 107, 0.08);
}

.connector-check-copy {
  display: grid;
  gap: 6px;
}

.connector-check-copy h4 {
  margin: 0;
  color: var(--ink);
  font-size: 1rem;
}

.connector-check-copy p {
  margin: 0;
  color: var(--muted);
  font-size: 0.85rem;
  line-height: 1.45;
}

.connector-check-steps {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.connector-check-steps li {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.connector-check-steps li i {
  margin-top: 2px;
  color: var(--muted);
}

.connector-check-steps li.passed i,
.connector-check-steps li.checked i {
  color: #8ff0bf;
}

.connector-check-steps li.failed i {
  color: #ffb4b4;
}

.connector-check-steps li span {
  display: grid;
  gap: 2px;
}

.connector-check-steps b {
  color: var(--ink);
  font-size: 0.82rem;
}

.connector-check-steps small {
  color: var(--quiet);
  font-size: 0.74rem;
}

.connector-check-detail {
  max-height: 180px;
  margin: 0;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  padding: 10px;
  border: 1px solid rgba(255, 107, 107, 0.25);
  border-radius: var(--radius);
  color: #ffb4b4;
  background: rgba(255, 107, 107, 0.08);
  font-size: 0.76rem;
}

.settings-save-button,
.settings-secondary-button,
.connector-account-card button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.settings-secondary-button {
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--panel-2);
  font-weight: 750;
  cursor: pointer;
}

.settings-secondary-button:hover:not(:disabled) {
  border-color: var(--line-strong);
  background: #202633;
}

.settings-secondary-button:disabled {
  opacity: 0.45;
  cursor: default;
}

.settings-secondary-button.danger {
  border-color: rgba(248, 113, 113, 0.34);
  color: #fecaca;
  background: rgba(127, 29, 29, 0.16);
}

.settings-icon-button,
.connector-account-icon-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  min-height: 32px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--ink);
  background: var(--panel-2);
  cursor: pointer;
}

.settings-icon-button:hover:not(:disabled),
.connector-account-icon-button:hover:not(:disabled) {
  border-color: var(--line-strong);
  background: #202633;
}

.settings-icon-button[data-workflow-tooltip]::after,
.settings-icon-button[data-workflow-tooltip]::before,
.connector-account-icon-button[data-workflow-tooltip]::after,
.connector-account-icon-button[data-workflow-tooltip]::before,
.connector-account-add-button[data-workflow-tooltip]::after,
.connector-account-add-button[data-workflow-tooltip]::before {
  position: absolute;
  left: 50%;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.settings-icon-button[data-workflow-tooltip]::after,
.connector-account-icon-button[data-workflow-tooltip]::after,
.connector-account-add-button[data-workflow-tooltip]::after {
  content: attr(data-workflow-tooltip);
  z-index: 10000;
  bottom: calc(100% + 9px);
  max-width: 220px;
  padding: 4px 7px;
  border: 1px solid var(--line-strong);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(9, 10, 12, 0.96);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.32);
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.15;
  white-space: nowrap;
  transform: translate(-50%, 4px);
}

.settings-icon-button[data-workflow-tooltip]::before,
.connector-account-icon-button[data-workflow-tooltip]::before,
.connector-account-add-button[data-workflow-tooltip]::before {
  content: "";
  z-index: 10001;
  bottom: calc(100% + 3px);
  border: 5px solid transparent;
  border-top-color: var(--line-strong);
  transform: translate(-50%, 4px);
}

.settings-icon-button[data-workflow-tooltip]:hover::after,
.settings-icon-button[data-workflow-tooltip]:hover::before,
.settings-icon-button[data-workflow-tooltip]:focus-visible::after,
.settings-icon-button[data-workflow-tooltip]:focus-visible::before,
.connector-account-icon-button[data-workflow-tooltip]:hover::after,
.connector-account-icon-button[data-workflow-tooltip]:hover::before,
.connector-account-icon-button[data-workflow-tooltip]:focus-visible::after,
.connector-account-icon-button[data-workflow-tooltip]:focus-visible::before,
.connector-account-add-button[data-workflow-tooltip]:hover::after,
.connector-account-add-button[data-workflow-tooltip]:hover::before,
.connector-account-add-button[data-workflow-tooltip]:focus-visible::after,
.connector-account-add-button[data-workflow-tooltip]:focus-visible::before {
  opacity: 1;
  transform: translate(-50%, 0);
}

.settings-inline-link-button {
  display: inline;
  margin: 0;
  padding: 0;
  border: 0;
  color: var(--accent);
  background: transparent;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.settings-inline-link-button:hover {
  color: #72eab6;
  text-decoration: underline;
}

.settings-inline-help-link {
  color: var(--accent);
  font-weight: 800;
  text-decoration: none;
}

.settings-inline-help-link:hover {
  color: #72eab6;
  text-decoration: underline;
}

.connector-account-list {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.18);
}

.connector-account-list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.connector-account-list-head h4 {
  margin: 0;
}

.connector-account-add-button {
  width: 32px;
  height: 32px;
  min-height: 32px;
  padding: 0;
  border: 1px solid rgba(var(--accent-rgb), 0.34);
  border-radius: 999px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
  cursor: pointer;
}

.connector-account-add-button:hover:not(:disabled) {
  border-color: var(--accent);
  background: rgba(var(--accent-rgb), 0.14);
}

.connector-account-add-button:disabled {
  opacity: 0.42;
  cursor: default;
}

.connector-empty-state {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 14px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.2);
}

.plaid-account-hierarchy {
  gap: 12px;
}

.plaid-connection-card,
.plaid-item-card,
.plaid-account-card {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(18, 23, 31, 0.52);
}

.plaid-connection-card {
  display: grid;
  gap: 10px;
  padding: 12px;
}

.plaid-connection-card > header,
.plaid-item-card > header,
.plaid-item-card > footer,
.plaid-account-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.plaid-connection-card h5,
.plaid-item-card h6,
.plaid-account-card b {
  margin: 0;
  color: var(--ink);
}

.plaid-connection-card p,
.plaid-item-card p,
.plaid-account-card small,
.plaid-account-toggle span {
  margin: 4px 0 0;
  color: var(--quiet);
  font-size: 0.74rem;
  line-height: 1.3;
}

.plaid-item-list,
.plaid-account-grid {
  display: grid;
  gap: 10px;
}

.plaid-item-card {
  display: grid;
  gap: 10px;
  padding: 10px;
  background: rgba(9, 10, 12, 0.22);
}

.plaid-account-grid {
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
}

.plaid-account-card {
  min-height: 72px;
  padding: 10px;
}

.plaid-account-card div {
  min-width: 0;
}

.plaid-account-card b,
.plaid-account-card small {
  display: block;
  overflow-wrap: anywhere;
}

.plaid-account-toggle {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  flex: 0 0 auto;
}

.plaid-account-toggle input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent);
}

.connector-empty-state > i {
  color: var(--quiet);
  font-size: 1.25rem;
}

.connector-empty-state b {
  color: var(--ink);
  font-size: 0.9rem;
}

.connector-account-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.connector-account-card div {
  display: grid;
  gap: 3px;
}

.connector-account-card small {
  color: var(--quiet);
}

.connector-account-card .connector-account-actions {
  justify-items: end;
  gap: 4px;
}

.connector-account-card button:not(.connector-account-icon-button) {
  height: 32px;
}

.connector-guide-panel {
  position: sticky;
  top: 18px;
  display: grid;
  gap: 12px;
  align-self: start;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.connector-guide-panel header {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}

.connector-guide-panel header > span {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  border-radius: var(--radius);
  color: #4285f4;
  background: rgba(66, 133, 244, 0.12);
}

.connector-guide-panel h4,
.connector-guide-panel h5,
.connector-guide-panel p {
  margin: 0;
}

.connector-guide-panel p {
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.36;
}

.connector-guide-panel h5 {
  color: var(--muted);
  font-size: 0.9rem;
}

.connector-guide-panel b {
  color: var(--ink);
}

.connector-guide-panel nav,
.connector-guide-links {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.connector-guide-panel a {
  color: var(--accent);
  text-decoration: none;
}

.connector-guide-panel nav a,
.connector-guide-links a {
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: rgba(9, 10, 12, 0.28);
  font-size: 0.76rem;
}

.connector-guide-panel nav a:hover,
.connector-guide-links a:hover {
  border-color: rgba(var(--accent-rgb), 0.45);
  color: var(--accent);
}

.connector-guide-section {
  scroll-margin-top: 18px;
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
  transition: border-color 160ms ease, background 160ms ease, box-shadow 160ms ease;
}

.connector-guide-section:target {
  border-color: rgba(61, 220, 151, 0.65);
  background: rgba(61, 220, 151, 0.08);
  box-shadow: 0 0 0 3px rgba(61, 220, 151, 0.08);
}

.connector-guide-section code {
  display: block;
  overflow-wrap: anywhere;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--muted);
  background: rgba(9, 10, 12, 0.44);
  font-size: 0.76rem;
}

@media (max-width: 1120px) {.connector-authorization-grid,
  .connector-credential-grid {
    grid-template-columns: 1fr;
  }

  .connector-app-summary > div {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {.connectors-settings-form {
    grid-template-columns: 1fr;
  }

  .connectors-settings-form > .connector-settings-card,
  .connectors-settings-form > .connector-guide-panel {
    grid-column: 1;
  }

  .connector-guide-panel {
    position: static;
  }
}

@media (max-width: 760px) {.connector-settings-header,
  .connector-catalog-section-head,
  .connector-authorization-grid,
  .connector-credential-grid,
  .connector-account-card {
    grid-template-columns: 1fr;
  }

  .connector-catalog-tools {
    justify-content: stretch;
  }

  .connector-catalog-search,
  .connector-catalog-tools select {
    width: 100%;
    min-width: 0;
  }

  .connector-catalog-count {
    margin-left: auto;
  }

  .connector-product-mark {
    display: none;
  }

  .connector-status-pill {
    justify-self: start;
  }

  .connector-app-summary > div {
    grid-template-columns: 1fr;
  }
}

.settings-detail-panel {
  width: 100%;
}

.settings-shell {
  grid-template-rows: 1fr;
}
`;

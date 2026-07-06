export const SHELL_ARTIFACT_PANEL_CSS = `
.artifact-panel {
  --artifact-head-height: 88px;
  position: relative;
  min-width: 48px;
  height: 100vh;
  display: none;
  grid-template-rows: auto auto auto minmax(0, 1fr);
  border-left: 1px solid var(--line);
  background: var(--panel);
  overflow: hidden;
}

.shell.inspector-available:not(.inspector-open) .artifact-panel {
  grid-column: 3;
  grid-template-rows: minmax(0, 1fr);
  width: 48px;
  display: grid;
  background: var(--nav);
}

.shell.inspector-open .artifact-panel {
  display: grid;
  z-index: 90;
  min-width: 300px;
}

.shell.inspector-open:not(.inspector-pinned) .artifact-panel {
  position: fixed;
  z-index: 90;
  top: 0;
  right: 0;
  width: min(var(--artifact-width), calc(100vw - var(--nav-width) - 28px));
  box-shadow: -24px 0 60px rgba(0, 0, 0, 0.42);
}

.shell.inspector-open:not(.inspector-pinned)::after {
  content: "";
  position: fixed;
  z-index: 89;
  inset: 0;
  background: rgba(0, 0, 0, 0.22);
  pointer-events: none;
}

.shell.inspector-open.inspector-pinned .artifact-panel {
  grid-column: 3;
}

.artifact-panel-rail {
  display: none;
}

.shell.inspector-available:not(.inspector-open) .artifact-panel-rail {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding-top: calc((var(--artifact-head-height) - 34px) / 2);
  border: 0;
  color: var(--muted);
  background: transparent;
}

.shell.inspector-available:not(.inspector-open) .artifact-panel-rail::before {
  content: "";
  position: absolute;
  top: var(--artifact-head-height);
  left: 0;
  right: 0;
  height: 1px;
  background: var(--line);
}

.artifact-rail-button {
  position: relative;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 10px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.artifact-rail-button:first-child {
  margin-bottom: calc((var(--artifact-head-height) - 34px) / 2 + 6px);
}

.artifact-rail-button:hover,
.artifact-rail-button:focus-visible {
  color: var(--accent);
  background: rgba(61, 220, 151, 0.06);
  border-color: rgba(61, 220, 151, 0.2);
  outline: none;
}

.artifact-rail-button.panel-icon {
  width: 34px;
  height: 34px;
  border-color: var(--line);
  border-radius: 8px;
}

.artifact-rail-button.panel-icon:hover,
.artifact-rail-button.panel-icon:focus-visible {
  border-color: rgba(61, 220, 151, 0.35);
}

.artifact-rail-button i {
  font-size: 1rem;
}

.artifact-rail-button span {
  position: absolute;
  right: -2px;
  bottom: -2px;
  min-width: 14px;
  min-height: 14px;
  display: inline-grid;
  place-items: center;
  border-radius: 999px;
  color: #07130f;
  background: var(--accent);
  font-size: 0.58rem;
  font-weight: 800;
}

.artifact-rail-button span[hidden] {
  display: none;
}

.artifact-rail-button span.dot {
  min-width: 7px;
  min-height: 7px;
  width: 7px;
  height: 7px;
  font-size: 0;
}

.shell:not(.inspector-open) .artifact-resizer,
.shell:not(.inspector-open) .artifact-panel-head,
.shell:not(.inspector-open) .artifact-panel-tabs,
.shell:not(.inspector-open) .artifact-panel-meta,
.shell:not(.inspector-open) .artifact-panel-content {
  display: none;
}

.artifact-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -4px;
  width: 8px;
  cursor: col-resize;
}

.artifact-resizer:hover {
  background: rgba(61, 220, 151, 0.2);
}

.artifact-panel-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  min-width: 0;
  min-height: var(--artifact-head-height);
  padding: 16px;
  border-bottom: 1px solid var(--line);
}

.artifact-panel-head h2 {
  margin: 0;
  font-size: 1rem;
  overflow-wrap: anywhere;
}

.agent-title-button {
  display: inline-flex;
  max-width: 100%;
  padding: 0;
  border: 0;
  color: var(--ink);
  background: transparent;
  font: inherit;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.agent-title-button:hover {
  color: var(--accent);
}

.panel-kicker {
  margin-bottom: 5px;
  color: var(--muted);
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0;
}

.panel-kicker:empty {
  display: none;
}

.panel-controls {
  display: flex;
  gap: 4px;
}

.panel-controls .panel-icon.active {
  color: var(--accent);
  border-color: rgba(61, 220, 151, 0.45);
  background: rgba(61, 220, 151, 0.12);
}

.artifact-panel-tabs {
  display: flex;
  gap: 6px;
  min-width: 0;
  overflow-x: auto;
  padding: 9px 16px 0;
}

.artifact-panel-tabs[hidden] {
  display: none;
}

.artifact-tab {
  max-width: 180px;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 7px 5px 9px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.025);
}

.artifact-tab.active {
  border-color: rgba(61, 220, 151, 0.55);
  color: var(--ink);
  background: var(--panel-2);
}

.artifact-tab-main {
  min-width: 0;
  padding: 0;
  border: 0;
  color: inherit;
  background: transparent;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.8rem;
  text-align: left;
  cursor: pointer;
}

.artifact-tab-close {
  width: 16px;
  height: 16px;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  border-radius: 999px;
  color: var(--quiet);
  background: transparent;
  cursor: pointer;
  font-size: 0.84rem;
  line-height: 1;
}

.artifact-tab-close:hover {
  color: var(--ink);
  background: rgba(255, 255, 255, 0.08);
}

.artifact-panel-meta {
  padding: 10px 16px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
  font-size: 0.84rem;
}

.artifact-panel-meta:empty {
  display: none;
}

.artifact-panel-content {
  min-width: 0;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: auto;
  padding: 18px;
}

.artifact-panel-content:has(> .artifact-document-frame),
.artifact-panel-content:has(.artifact-tab-pane:not([hidden]) .artifact-document-frame) {
  overflow: hidden;
}

.artifact-tab-panes {
  min-width: 0;
  min-height: 0;
  height: 100%;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
}

.artifact-tab-pane {
  min-width: 0;
  min-height: 0;
  height: 100%;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
}

.artifact-tab-pane[hidden] {
  display: none;
}

.conversation-file-note {
  margin: 0 0 12px;
  padding: 8px 10px;
  border: 1px solid rgba(251, 191, 36, 0.28);
  border-radius: var(--radius);
  color: var(--warning);
  background: rgba(251, 191, 36, 0.08);
  font-size: 0.82rem;
}

.conversation-asset-download {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.artifact-rendered {
  display: grid;
  gap: 12px;
  line-height: 1.55;
}

.artifact-rendered h1,
.artifact-rendered h2,
.artifact-rendered h3,
.artifact-rendered p,
.artifact-rendered ul {
  margin: 0;
}

.artifact-rendered h1 {
  font-size: 1.25rem;
}

.artifact-rendered h2 {
  margin-top: 8px;
  font-size: 1.08rem;
}

.run-approval-history,
.run-retry-correction,
.run-approval-status,
.run-retry-status {
  display: grid;
  gap: 8px;
}

.run-approval-status,
.run-retry-status {
  padding: 10px;
  border: 1px solid rgba(94, 165, 255, 0.35);
  border-radius: 8px;
  background: rgba(94, 165, 255, 0.08);
}

.run-approval-status b,
.run-approval-status p,
.run-approval-status small,
.run-retry-status b,
.run-retry-status p,
.run-retry-status small {
  margin: 0;
}

.run-approval-status p,
.run-approval-status small,
.run-retry-status p,
.run-retry-status small {
  color: var(--muted);
}

.run-approval-status.approved {
  border-color: rgba(61, 220, 151, 0.35);
  background: rgba(61, 220, 151, 0.08);
}

.run-approval-status.failed {
  border-color: rgba(255, 180, 84, 0.45);
  background: rgba(255, 180, 84, 0.1);
}

.run-retry-status.completed {
  border-color: rgba(61, 220, 151, 0.35);
  background: rgba(61, 220, 151, 0.08);
}

.run-retry-status.failed,
.run-retry-status.canceled {
  border-color: rgba(255, 95, 95, 0.35);
  background: rgba(255, 95, 95, 0.08);
}

.run-approval-history-item {
  display: grid;
  gap: 4px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.025);
}

.run-approval-history-item.rejected {
  border-color: rgba(255, 95, 95, 0.35);
}

.run-approval-history-item b,
.run-approval-history-item small,
.run-approval-history-item p,
.run-retry-correction label {
  margin: 0;
}

.run-approval-history-item small,
.run-approval-history-item p {
  color: var(--muted);
}

.run-retry-correction textarea,
.approval-note-input {
  width: 100%;
  min-height: 68px;
  resize: vertical;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 8px 10px;
  color: var(--ink);
  background: var(--panel-2);
}

.run-retry-section.focused {
  border-radius: 10px;
  outline: 2px solid rgba(94, 165, 255, 0.62);
  outline-offset: 6px;
}

.session-log-detail .agent-chat-messages {
  max-height: none;
}

.artifact-rendered h3 {
  margin-top: 6px;
  font-size: 0.98rem;
}

.artifact-rendered ul {
  padding-left: 20px;
}

.artifact-rendered code {
  padding: 2px 5px;
  border-radius: 5px;
  background: var(--panel-2);
}

.artifact-image-preview {
  margin: 0;
  display: grid;
  gap: 10px;
}

.artifact-image-preview img {
  max-width: 100%;
  max-height: min(70vh, 760px);
  object-fit: contain;
  border: 1px solid var(--line);
  background: #05070b;
}

.artifact-image-preview figcaption {
  color: var(--muted);
  font-size: 12px;
  word-break: break-word;
}

.artifact-document-frame {
  min-width: 0;
  min-height: 0;
  flex: 1 1 0;
  display: flex;
}

.artifact-document-preview {
  width: 100%;
  min-height: 0;
  height: 100%;
  flex: 1 1 auto;
  display: block;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel-2);
}

.artifact-document-actions {
  flex: 0 0 auto;
  display: flex;
  justify-content: flex-end;
  margin-bottom: 10px;
}

.artifact-document-actions a {
  border: 1px solid var(--line);
  border-radius: 6px;
  color: var(--muted);
  font-size: 12px;
  padding: 6px 9px;
  text-decoration: none;
}

.artifact-document-actions a:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.artifact-download-preview {
  align-items: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  justify-content: center;
  min-height: 260px;
  padding: 28px;
  text-align: center;
}

.artifact-download-preview i {
  color: var(--accent);
  font-size: 42px;
}

.artifact-download-preview h3 {
  margin: 0;
}

.artifact-download-preview p {
  color: var(--muted);
  margin: 0;
  max-width: 360px;
}

.session-detail {
  display: grid;
  gap: 14px;
  line-height: 1.5;
}

.detail-row {
  display: grid;
  gap: 5px;
}

.detail-row span {
  color: var(--quiet);
  font-size: 0.74rem;
  text-transform: uppercase;
  letter-spacing: 0;
}

.detail-row p {
  margin: 0;
  white-space: pre-wrap;
}

.inspector-empty-state {
  min-height: 180px;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 8px;
  padding: 28px 18px;
  color: var(--muted);
  text-align: center;
}

.inspector-empty-state i {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(61, 220, 151, 0.28);
  border-radius: 999px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.06);
}

.inspector-empty-state h3,
.inspector-empty-state p {
  margin: 0;
}

.inspector-empty-state h3 {
  color: var(--ink);
  font-size: 0.95rem;
}

.inspector-empty-state p {
  max-width: 32rem;
  line-height: 1.45;
}

.panel-action-row {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.project-context-document-toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 8px 0 12px;
}

.project-context-document-toolbar > span {
  margin-right: auto;
  color: var(--muted);
  font-size: 0.82rem;
}

.project-context-document-toolbar > div {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.panel-action-row.session-actions {
  justify-content: flex-start;
}

.agent-session-detail {
  gap: 16px;
}

.agent-session-card {
  display: grid;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.025);
}

.agent-session-card header {
  display: grid;
  gap: 4px;
}

.agent-session-card header span,
.agent-session-field span {
  color: var(--quiet);
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0;
}

.agent-session-card header strong {
  color: var(--ink);
  font-size: 0.92rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.agent-session-fields {
  display: grid;
  gap: 8px;
  padding-top: 2px;
}

.agent-session-field {
  display: grid;
  gap: 3px;
}

.agent-session-field p {
  margin: 0;
  color: var(--muted);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.run-control-row {
  justify-content: flex-start;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.025);
}

.run-control-row .quiet-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.panel-file-list {
  display: grid;
  gap: 6px;
}

.session-event-list {
  display: grid;
  gap: 8px;
}

.session-event-item {
  min-width: 0;
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr);
  gap: 9px;
  align-items: start;
}

.session-event-item > i {
  width: 7px;
  height: 7px;
  margin-top: 7px;
  border-radius: 999px;
  background: var(--accent);
  box-shadow: 0 0 0 3px rgba(61, 220, 151, 0.1);
}

.session-event-item.blocked > i {
  background: var(--danger);
  box-shadow: 0 0 0 3px rgba(255, 104, 104, 0.1);
}

.session-event-item header {
  min-width: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.session-event-item strong {
  min-width: 0;
  color: var(--ink);
  font-size: 0.82rem;
  overflow-wrap: anywhere;
}

.session-event-item time {
  flex: 0 0 auto;
  color: var(--quiet);
  font-size: 0.72rem;
}

.session-event-item p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.asset-file-group {
  display: grid;
  gap: 8px;
  border-bottom: 1px solid var(--line);
  padding: 10px 0 12px;
}

.asset-file-group:first-child {
  padding-top: 0;
}

.asset-file-group:last-child {
  border-bottom: 0;
  padding-bottom: 0;
}

.asset-file-group summary {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  gap: 4px 10px;
  align-items: baseline;
  color: var(--ink);
  cursor: pointer;
  list-style: none;
}

.asset-file-group summary::-webkit-details-marker {
  display: none;
}

.asset-file-group summary span {
  min-width: 0;
  color: var(--ink);
  font-size: 0.86rem;
  font-weight: 700;
  text-transform: none;
}

.asset-file-group summary strong {
  color: var(--quiet);
  font-size: 0.74rem;
  font-weight: 700;
}

.asset-file-group summary small {
  grid-column: 1 / -1;
  min-width: 0;
  overflow: hidden;
  color: var(--quiet);
  font-size: 0.74rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asset-file-group summary:hover span {
  color: var(--accent);
}

.panel-file-button {
  min-width: 0;
  display: grid;
  gap: 2px;
  padding: 8px 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(255, 255, 255, 0.025);
  text-align: left;
  cursor: pointer;
}

.panel-file-button:hover {
  border-color: rgba(61, 220, 151, 0.55);
  background: var(--panel-2);
}

.panel-file-button-head {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  gap: 10px;
  align-items: baseline;
}

.panel-file-button strong,
.panel-file-button small,
.panel-file-button time {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-file-button small {
  color: var(--quiet);
  font-size: 0.76rem;
}

.panel-file-button time {
  color: var(--quiet);
  font-size: 0.74rem;
  font-weight: 600;
}

.agent-row-changes {
  display: grid;
  gap: 2px;
  min-width: 0;
  color: var(--muted);
  font-size: 0.82rem;
}

.agent-row-changes > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-change-delta {
  display: inline-flex;
  gap: 4px;
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
}

.file-change-delta .additions {
  color: var(--accent);
}

.file-change-delta .deletions {
  color: var(--danger);
}

.visual-diff {
  display: grid;
  gap: 0;
  padding: 0;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.78rem;
  line-height: 1.45;
}

.diff-row {
  display: grid;
  grid-template-columns: 46px 46px minmax(0, 1fr);
  min-width: max-content;
}

.diff-row code {
  min-width: 0;
  padding: 1px 10px;
  white-space: pre;
}

.diff-line-no {
  padding: 1px 8px;
  color: var(--quiet);
  text-align: right;
  user-select: none;
  border-right: 1px solid rgba(148, 163, 184, 0.12);
}

.diff-row.added {
  background: rgba(61, 220, 151, 0.1);
}

.diff-row.added code {
  color: color-mix(in srgb, var(--accent) 82%, white);
}

.diff-row.removed {
  background: rgba(248, 113, 113, 0.1);
}

.diff-row.removed code {
  color: color-mix(in srgb, var(--danger) 84%, white);
}

.diff-row.hunk {
  background: rgba(96, 165, 250, 0.08);
}

.diff-row.hunk code,
.diff-row.meta code {
  color: var(--muted);
}

.file-change-view-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.file-change-view-tab {
  max-width: 100%;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.025);
  font-size: 0.78rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.file-change-view-tab:hover,
.file-change-view-tab.active {
  color: var(--text);
  background: var(--panel-2);
}

.file-change-view-tab.active {
  border-color: color-mix(in srgb, var(--accent) 52%, var(--line));
}

.run-file-changes {
  display: grid;
  margin-top: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
  background: rgba(255, 255, 255, 0.025);
}

.run-file-changes-head,
.run-file-change-row {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 11px;
}

.run-file-changes-head {
  background: rgba(255, 255, 255, 0.025);
}

.run-file-change-row {
  width: 100%;
  border: 0;
  border-top: 1px solid var(--line);
  color: var(--ink);
  background: transparent;
  font-size: 0.86rem;
  text-align: left;
  cursor: pointer;
}

.run-file-change-row:hover {
  background: var(--panel-2);
}

.run-file-change-row span:first-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-artifact-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

.run-artifact-links strong {
  flex-basis: 100%;
  font-size: 0.84rem;
}

.run-artifact-link {
  min-width: 0;
  max-width: 240px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--ink);
  background: rgba(255, 255, 255, 0.025);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.run-approval-card {
  margin-top: 12px;
}

.inspector-approval-list {
  display: grid;
  gap: 12px;
}

.inspector-approval-item {
  display: grid;
  gap: 10px;
  min-width: 0;
}

.inspector-approval-item > header {
  display: grid;
  gap: 3px;
}

.inspector-approval-item > header strong {
  color: var(--text);
}

.inspector-approval-item > header small {
  color: var(--muted);
  line-height: 1.35;
}

.run-approval-inline {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
  color: var(--ink);
  font-size: 0.84rem;
}

.run-approval-inline span {
  flex-basis: 100%;
  color: var(--warn);
  font-weight: 650;
}

.approval-review-summary {
  flex-basis: 100%;
  display: grid;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.025);
}

.approval-review-summary div:first-child {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.approval-review-summary strong,
.approval-review-summary small,
.approval-review-warning {
  margin: 0;
}

.approval-review-summary small,
.approval-review-warning {
  color: var(--muted);
}

.approval-review-files,
.approval-review-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.approval-review-file-links {
  margin-top: 0;
}

.approval-review-files span {
  flex: 0 1 auto;
  flex-basis: auto;
  display: inline-flex;
  gap: 8px;
  align-items: center;
  max-width: 100%;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--ink);
  background: var(--panel-2);
}

.approval-review-files b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quiet-button.primary {
  color: var(--accent-ink);
  background: var(--accent);
}

.quiet-button.danger {
  color: var(--danger);
}

.quiet-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.run-artifact-link:hover {
  border-color: rgba(61, 220, 151, 0.55);
  background: var(--panel-2);
}

.run-panel-detail .detail-row p {
  overflow-wrap: anywhere;
}

.run-panel-section {
  display: grid;
  gap: 10px;
  padding: 10px 0 0;
  border-top: 1px solid var(--line);
}

.run-panel-section summary {
  min-width: 0;
  display: grid;
  gap: 2px;
  color: var(--ink);
  cursor: pointer;
  list-style: none;
}

.run-panel-section summary::-webkit-details-marker {
  display: none;
}

.run-panel-section summary span {
  color: var(--ink);
  font-size: 0.84rem;
  font-weight: 750;
  text-transform: none;
}

.run-panel-section summary small {
  min-width: 0;
  overflow: hidden;
  color: var(--quiet);
  font-size: 0.74rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-panel-section summary:hover span {
  color: var(--accent);
}

.run-panel-section-body {
  display: grid;
  gap: 14px;
}

.run-panel-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.run-panel-chip {
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(255, 255, 255, 0.03);
  font-style: normal;
  font-size: 0.76rem;
}

.run-panel-chip b {
  color: var(--ink);
}

.run-decision-trail {
  gap: 8px;
}

.run-decision-grid {
  display: grid;
  gap: 8px;
}

.run-decision-card {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.025);
}

.run-decision-card header {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.run-decision-card header i {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
  font-size: 0.78rem;
}

.run-decision-card header div,
.run-decision-card p,
.run-decision-note {
  min-width: 0;
}

.run-decision-card header b,
.run-decision-card header small {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-decision-card header small,
.run-decision-card p,
.run-decision-note {
  color: var(--muted);
}

.run-decision-card p {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.run-decision-note {
  font-size: 0.76rem;
  overflow-wrap: anywhere;
}

.run-decision-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.run-decision-card.ready {
  border-color: rgba(61, 220, 151, 0.28);
}

.run-decision-card.attention {
  border-color: rgba(255, 185, 72, 0.38);
  background: rgba(255, 185, 72, 0.06);
}

.run-decision-card.danger {
  border-color: rgba(255, 95, 95, 0.34);
  background: rgba(255, 95, 95, 0.06);
}

.run-decision-card.attention header i {
  color: var(--warn);
  background: rgba(255, 185, 72, 0.1);
}

.run-decision-card.danger header i {
  color: var(--danger);
  background: rgba(255, 95, 95, 0.1);
}

.run-ledger {
  gap: 8px;
}

.run-ledger-card {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 10px;
  border: 1px solid rgba(94, 165, 255, 0.28);
  border-radius: var(--radius);
  background: rgba(94, 165, 255, 0.055);
}

.run-ledger-card header,
.run-ledger-card header div {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.run-ledger-card header b,
.run-ledger-card header small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-ledger-card header small {
  color: var(--muted);
}

.run-ledger-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.run-ledger-metric {
  display: grid;
  gap: 1px;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.12);
}

.run-ledger-metric span,
.run-ledger-metric small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-ledger-metric span {
  color: var(--quiet);
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
}

.run-ledger-metric b {
  color: var(--ink);
}

.run-ledger-metric small {
  color: var(--muted);
  font-size: 0.72rem;
}

.run-ledger-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.run-ledger-files span,
.run-ledger-files small {
  max-width: 100%;
  padding: 4px 7px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--ink);
  background: rgba(255, 255, 255, 0.035);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.76rem;
}

.run-ledger-files small {
  color: var(--muted);
}

.run-architect-handoff {
  gap: 8px;
}

.run-architect-card {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 10px;
  border: 1px solid rgba(255, 185, 72, 0.34);
  border-radius: var(--radius);
  background: rgba(255, 185, 72, 0.055);
}

.run-architect-card header {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.run-architect-card header i {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  color: var(--warn);
  background: rgba(255, 185, 72, 0.12);
  font-size: 0.78rem;
}

.run-architect-card header div,
.run-architect-block,
.run-architect-block ul,
.run-architect-note {
  min-width: 0;
}

.run-architect-card header b,
.run-architect-card header small {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-architect-card header small,
.run-architect-note {
  color: var(--muted);
}

.run-architect-block {
  display: grid;
  gap: 4px;
}

.run-architect-block span {
  color: var(--quiet);
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
}

.run-architect-block ul {
  display: grid;
  gap: 3px;
  margin: 0;
  padding-left: 16px;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.run-architect-note {
  font-size: 0.76rem;
  overflow-wrap: anywhere;
}

.run-git-ledger {
  gap: 8px;
}

.run-git-ledger-list {
  display: grid;
  gap: 8px;
}

.run-git-ledger-item {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.025);
}

.run-git-ledger-item.completed {
  border-color: rgba(61, 220, 151, 0.28);
}

.run-git-ledger-item.failed {
  border-color: rgba(255, 95, 95, 0.34);
  background: rgba(255, 95, 95, 0.06);
}

.run-git-ledger-item header {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.run-git-ledger-item header i {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
  font-size: 0.78rem;
}

.run-git-ledger-item header div,
.run-git-ledger-item p {
  min-width: 0;
}

.run-git-ledger-item header b,
.run-git-ledger-item header small {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-git-ledger-item header small,
.run-git-ledger-item p {
  color: var(--muted);
}

.run-git-ledger-item p {
  margin: 0;
  overflow-wrap: anywhere;
}

.run-git-ledger-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.run-git-ledger-files span,
.run-git-ledger-files small {
  max-width: 100%;
  padding: 4px 7px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--ink);
  background: rgba(255, 255, 255, 0.035);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.76rem;
}

.run-git-ledger-files small {
  color: var(--muted);
}

.run-task-queue {
  gap: 8px;
}

.run-task-queue-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: flex-start;
}

.run-task-card-list {
  display: grid;
  gap: 8px;
}

.run-task-card {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.run-task-card.active {
  border-color: rgba(61, 220, 151, 0.45);
  background: rgba(61, 220, 151, 0.06);
}

.run-task-card.passed,
.run-task-card.complete {
  border-color: rgba(61, 220, 151, 0.28);
}

.run-task-card.failed,
.run-task-card.blocked {
  border-color: rgba(255, 95, 95, 0.34);
}

.run-task-card.escalated {
  border-color: rgba(255, 185, 72, 0.42);
}

.run-task-card header,
.run-task-card header div {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.run-task-card header b,
.run-task-card header small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-task-card header small,
.run-task-card-field span {
  color: var(--muted);
}

.run-task-card-field {
  display: grid;
  gap: 4px;
}

.run-task-card-field span {
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
}

.run-task-card-field ul {
  display: grid;
  gap: 3px;
  margin: 0;
  padding-left: 16px;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.run-task-card-artifacts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.run-task-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 2px;
}

.run-task-card-actions .quiet-button.compact {
  min-height: 26px;
  padding: 4px 7px;
  gap: 5px;
  font-size: 0.76rem;
}

.run-panel-research-grid {
  display: grid;
  gap: 10px;
}

.run-panel-research-group {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.run-panel-research-group header {
  display: grid;
  gap: 2px;
}

.run-panel-research-group header b,
.run-panel-research-group header small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run-panel-research-group header small {
  color: var(--muted);
}
`;

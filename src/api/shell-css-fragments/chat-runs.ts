export const SHELL_CHAT_RUNS_CSS = `
.chat-log {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 60px max(14px, calc((100% - 920px) / 2)) 34px;
  overflow: auto;
}

.chat-log:empty::before {
  content: "";
  flex: 1;
}

.project-context-tray {
  display: grid;
  gap: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
  padding: 12px;
}

.project-context-tray header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.project-context-new {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--accent);
}

.project-context-new:hover {
  border-color: var(--accent);
}

.project-context-tray header div,
.project-context-item span {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.project-context-tray strong {
  color: var(--ink);
  font-size: 0.9rem;
}

.project-context-tray small,
.project-context-item small {
  color: var(--muted);
  font-size: 0.76rem;
}

.project-context-items {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
}

.project-context-item {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  min-height: 48px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--ink);
  text-align: left;
  padding: 8px;
}

.project-context-item:hover {
  border-color: var(--accent);
}

.project-context-item i {
  color: var(--accent);
}

.shell-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 140;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.48);
  backdrop-filter: blur(8px);
}

.shell-dialog-overlay[hidden] {
  display: none;
}

.shell-dialog-card {
  width: min(520px, 100%);
  max-height: min(720px, calc(100vh - 48px));
  overflow: auto;
  display: grid;
  gap: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45);
  padding: 18px;
}

.shell-dialog-card header,
.shell-dialog-card footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.shell-dialog-card header p,
.shell-dialog-card header h3,
.shell-dialog-card header span,
.shell-dialog-message {
  margin: 0;
}

.shell-dialog-card header p,
.shell-dialog-card header span,
.shell-dialog-message {
  color: var(--muted);
  font-size: 0.78rem;
}

.shell-dialog-card header h3 {
  color: var(--ink-strong);
  font-size: 1rem;
}

.shell-dialog-field {
  display: grid;
  gap: 8px;
}

.shell-dialog-field span {
  color: var(--ink);
  font-size: 0.82rem;
  font-weight: 700;
}

.shell-dialog-field input,
.shell-dialog-field select,
.shell-dialog-field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--ink);
  padding: 10px;
  font: inherit;
  resize: vertical;
}

.shell-dialog-card footer {
  justify-content: flex-end;
}

.shell-dialog-card footer button {
  min-height: 34px;
}

.shell-dialog-card .primary-button {
  border-color: var(--accent);
  background: var(--accent);
  color: #06110f;
}

.shell-dialog-card .primary-button.danger {
  border-color: var(--danger);
  background: var(--danger);
  color: #160607;
}

.chat-empty-state {
  width: min(520px, 100%);
  margin: auto;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  align-items: center;
  gap: 14px;
  color: var(--muted);
}

.chat-empty-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--accent);
  background: var(--panel);
}

.chat-empty-state h2,
.chat-empty-state p {
  margin: 0;
}

.chat-empty-state h2 {
  color: var(--ink);
  font-size: 1rem;
}

.chat-empty-state p {
  margin-top: 3px;
  font-size: 0.86rem;
}

.chat-empty-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.chat-log.research-chat-log {
  grid-column: 1 / -1;
  grid-row: 1 / 3;
  display: block;
  min-height: 0;
  padding: 0;
  overflow: hidden;
}

#shell-view-chat.research-chat-view {
  grid-template-columns: var(--research-sources-width, 300px) 1px minmax(360px, 1fr) 1px var(--research-studio-width, 320px);
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 0;
  padding: 0;
}

#shell-view-chat.research-chat-view.research-sources-collapsed {
  grid-template-columns: 58px 1px minmax(360px, 1fr) 1px var(--research-studio-width, 320px);
}

#shell-view-chat.research-chat-view.research-studio-collapsed {
  grid-template-columns: var(--research-sources-width, 300px) 1px minmax(360px, 1fr) 1px 58px;
}

#shell-view-chat.research-chat-view.research-sources-collapsed.research-studio-collapsed {
  grid-template-columns: 58px 1px minmax(360px, 1fr) 1px 58px;
}

#shell-view-chat.research-chat-view .composer {
  grid-column: 3;
  grid-row: 2;
  width: auto;
  max-width: none;
  margin: 0 18px 18px;
  align-self: stretch;
  justify-self: stretch;
  z-index: 3;
}

#shell-view-chat.active-view::after {
  content: "";
  grid-row: 2;
  grid-column: 1 / -1;
  align-self: stretch;
  justify-self: stretch;
  pointer-events: none;
  z-index: 2;
  background: linear-gradient(
    to top,
    rgba(9, 10, 12, 0.98) 0%,
    rgba(9, 10, 12, 0.72) 48%,
    rgba(9, 10, 12, 0) 100%
  );
}

#shell-view-chat.research-chat-view::after {
  grid-column: 3;
}

#shell-view-chat.research-chat-view #chat-jump-latest {
  left: 50%;
  bottom: 136px;
}

.research-workspace {
  min-height: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: var(--research-sources-width, 300px) 1px minmax(360px, 1fr) 1px var(--research-studio-width, 320px);
  gap: 0;
}

.research-workspace.sources-collapsed {
  grid-template-columns: 58px 1px minmax(360px, 1fr) 1px var(--research-studio-width, 320px);
}

.research-workspace.studio-collapsed {
  grid-template-columns: var(--research-sources-width, 300px) 1px minmax(360px, 1fr) 1px 58px;
}

.research-workspace.sources-collapsed.studio-collapsed {
  grid-template-columns: 58px 1px minmax(360px, 1fr) 1px 58px;
}

.research-panel,
.research-center-panel {
  min-width: 0;
  min-height: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.research-panel {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.workspace-resize-handle {
  position: relative;
  z-index: 4;
  background: var(--line);
  cursor: col-resize;
}

.workspace-resize-handle::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: -4px;
  right: -4px;
}

.workspace-resize-handle:hover {
  background: rgba(61, 220, 151, 0.42);
}

.research-panel.collapsed header {
  min-height: 58px;
  height: 58px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 14px 16px;
}

.research-panel.collapsed header > div {
  display: none;
}

.research-panel.collapsed header .panel-icon {
  flex: 0 0 auto;
}

.research-panel.collapsed {
  position: relative;
}

.research-sources-panel.collapsed::before {
  content: "Sources";
  position: absolute;
  top: 74px;
  left: 50%;
  transform: translateX(-50%) rotate(180deg);
  writing-mode: vertical-rl;
  color: var(--ink);
  font-size: 1rem;
  font-weight: 700;
  line-height: 1;
}

.research-sources-panel.collapsed::after {
  content: attr(data-source-count);
  position: absolute;
  top: 156px;
  left: 50%;
  transform: translateX(-50%);
  min-width: 24px;
  min-height: 24px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--ink);
  background: var(--panel-2);
  font-size: 0.76rem;
  font-weight: 700;
}

.research-sources-panel.collapsed[data-source-count="0"]::after {
  display: none;
}

.research-panel.collapsed header p,
.research-panel.collapsed .research-source-form,
.research-panel.collapsed .research-source-list,
.research-panel.collapsed .research-studio-grid,
.research-panel.collapsed .research-studio-saved {
  display: none;
}

.research-panel header,
.research-center-header {
  height: 58px;
  min-height: 58px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line);
  overflow: hidden;
}

.research-panel header > div,
.research-center-header > div {
  min-width: 0;
}

.research-panel h2,
.research-center-header h1,
.research-studio-saved h3 {
  margin: 0;
  color: var(--ink);
  font-size: 1rem;
  line-height: 1.15;
  letter-spacing: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.research-panel p,
.research-center-header p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 0.78rem;
  line-height: 1.15;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.research-source-form {
  display: grid;
  gap: 10px;
  margin: 14px 16px 12px;
}

.research-source-dropzone {
  padding: 12px;
  border: 1px dashed var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.02);
}

.research-source-dropzone:focus-within {
  border-color: rgba(61, 220, 151, 0.58);
  background: rgba(61, 220, 151, 0.04);
}

.research-source-dropzone.drag-active {
  border-color: rgba(61, 220, 151, 0.78);
  background: rgba(61, 220, 151, 0.08);
}

.research-source-form label {
  display: grid;
  gap: 6px;
  color: var(--muted);
  font-size: 0.75rem;
}

.research-source-combo {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 36px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--bg);
}

.research-source-combo:focus-within {
  border-color: rgba(61, 220, 151, 0.58);
}

.research-source-combo input {
  min-width: 0;
  min-height: 38px;
  border: 0;
  color: var(--ink);
  background: transparent;
  padding: 0 10px;
  font: inherit;
}

.research-source-combo button {
  display: grid;
  place-items: center;
  color: var(--ink);
  background: var(--panel-2);
  cursor: pointer;
}

.research-source-combo button:hover {
  color: var(--accent);
}

.research-add-button {
  min-height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--ink);
  background: var(--panel-2);
  font: inherit;
}

.research-add-button:disabled,
.research-studio-tool:disabled,
.research-panel .panel-icon:disabled {
  opacity: 0.62;
  cursor: default;
}

.research-add-button:not(:disabled) {
  cursor: pointer;
}

.research-add-button:not(:disabled):hover {
  border-color: rgba(61, 220, 151, 0.5);
}

.research-drop-hint {
  min-height: 42px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  padding: 0 2px;
  font-size: 0.78rem;
  line-height: 1.35;
}

.research-drop-hint i {
  color: var(--accent);
}

.research-source-list,
.research-studio-saved {
  min-height: 0;
  display: grid;
  gap: 8px;
  padding: 0 12px 14px;
  overflow: auto;
}

.research-source-row,
.research-studio-output,
.research-output-chip {
  width: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  border: 1px solid transparent;
  border-radius: var(--radius);
  color: var(--ink);
  background: transparent;
  padding: 9px 10px;
  text-align: left;
  cursor: pointer;
  font: inherit;
}

.research-source-row.queued {
  grid-template-columns: 20px 30px minmax(0, 1fr) 28px;
}

.research-source-row.discovered {
  grid-template-columns: 30px minmax(0, 1fr) auto;
}

.research-source-section-label {
  color: var(--muted);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 8px 8px 2px;
}

.research-source-section-label.evidence-log {
  margin-top: 6px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.research-source-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.research-source-actions button {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.research-source-actions button:hover {
  color: var(--accent);
  background: rgba(255, 255, 255, 0.06);
}

.research-source-check {
  display: grid;
  place-items: center;
}

.research-source-check input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--accent);
  cursor: pointer;
}

.research-source-remove {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  color: var(--muted);
  background: transparent;
  border-radius: 7px;
  cursor: pointer;
}

.research-source-remove:hover {
  color: var(--danger);
  background: rgba(255, 255, 255, 0.06);
}

.research-source-row:hover,
.research-studio-output:hover,
.research-output-chip:hover {
  border-color: var(--line);
  background: var(--panel-2);
}

.research-artifact-icon {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.12);
}

.research-source-copy,
.research-studio-output span:last-child,
.research-output-chip span:last-child {
  min-width: 0;
  display: grid;
  gap: 2px;
}

.research-source-title-link {
  min-width: 0;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: inherit;
  background: transparent;
  border: 0;
  padding: 0;
  font: inherit;
  font-size: 0.86rem;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.research-source-title-link:hover,
.research-source-title-link:focus-visible {
  color: var(--accent);
  outline: none;
}

.research-source-row strong,
.research-studio-output strong,
.research-output-chip strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.86rem;
}

.research-source-row small,
.research-studio-output small,
.research-output-chip small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--muted);
  font-size: 0.72rem;
}

.research-empty-note {
  display: grid;
  place-items: center;
  gap: 8px;
  min-height: 180px;
  padding: 18px;
  color: var(--muted);
  text-align: center;
}

.research-empty-note i {
  color: var(--quiet);
  font-size: 1.2rem;
}

.research-empty-note p {
  max-width: 220px;
  margin: 0;
  line-height: 1.45;
}

.research-source-preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 0 14px;
}

.research-center-panel {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: transparent;
}

.research-center-scroll {
  min-height: 0;
  display: grid;
  align-content: start;
  gap: 14px;
  padding: 18px clamp(12px, 3vw, 34px) 230px;
  overflow: auto;
}

.research-blank-canvas,
.research-progress-card {
  width: min(760px, 100%);
  display: grid;
  gap: 10px;
}

.research-summary-card {
  width: 100%;
  display: grid;
  gap: 10px;
}

.research-blank-canvas {
  margin: 34px auto;
}

.research-start-message {
  width: 100%;
}

.research-hero-icon {
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--accent);
  background: var(--panel);
  font-size: 1.25rem;
}

.research-blank-canvas h2,
.research-progress-card h2 {
  margin: 0;
  color: var(--ink);
  font-size: 1.55rem;
  font-weight: 650;
}

.research-blank-canvas p,
.research-progress-card p {
  max-width: 660px;
  margin: 0;
  color: var(--muted);
  line-height: 1.55;
}

.research-progress-card {
  margin: 8px auto;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.research-summary-card {
  margin: 0 auto;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.research-progress-card.failed {
  border-color: rgba(255, 92, 92, 0.38);
}

.research-card-kicker {
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 650;
  text-transform: uppercase;
}

.research-progress-meter {
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--panel-2);
}

.research-progress-meter span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 180ms ease;
}

.research-progress-meta,
.research-question-suggestions,
.research-inline-output-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.research-progress-meta span,
.research-question-suggestions button {
  min-height: 30px;
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: var(--panel-2);
  padding: 0 10px;
  font-size: 0.78rem;
}

.research-question-suggestions button {
  color: var(--ink);
  cursor: pointer;
  font: inherit;
  font-size: 0.82rem;
}

.research-question-suggestions button:hover {
  border-color: rgba(61, 220, 151, 0.5);
}

.research-response-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  margin-bottom: 14px;
}

.research-response-actions + .research-question-suggestions {
  margin-top: 0;
}

.research-save-note-button {
  gap: 7px;
}

.research-summary-content a,
.research-chat-thread .markdown-body a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  color: var(--muted);
  text-decoration: none;
  border: 1px solid rgba(148, 163, 184, 0.34);
  border-radius: 5px;
  padding: 0 5px;
  font-size: 0.82em;
  font-weight: 500;
  line-height: 1.55;
  vertical-align: baseline;
  background: transparent;
  overflow-wrap: anywhere;
}

.research-summary-content a::after,
.research-chat-thread .markdown-body a::after {
  content: "\\2197";
  font-size: 0.72em;
  line-height: 1;
  opacity: 0.72;
}

.research-summary-content a:hover,
.research-chat-thread .markdown-body a:hover {
  color: var(--ink);
  border-color: rgba(203, 213, 225, 0.56);
  background: rgba(255, 255, 255, 0.025);
}

.research-progress-list {
  display: grid;
  gap: 8px;
}

.research-progress-row {
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg);
}

.research-progress-row strong,
.research-progress-row p {
  margin: 0;
}

.research-progress-row p {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--muted);
  font-size: 0.78rem;
}

.research-progress-row small {
  color: var(--quiet);
  font-size: 0.72rem;
}

.research-status-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: var(--quiet);
}

.research-status-dot.running,
.research-status-dot.queued,
.research-status-dot.planned {
  background: var(--accent);
}

.research-status-dot.completed {
  background: #62d26f;
}

.research-status-dot.failed,
.research-status-dot.blocked {
  background: #ff6666;
}

.research-summary-content {
  width: 100%;
  max-width: none;
}

.research-summary-card .research-summary-content,
.research-summary-card .run-answer {
  width: 100%;
  max-width: none;
}

.research-summary-content,
.research-chat-thread .markdown-body {
  line-height: 1.58;
}

.research-summary-content p,
.research-summary-content ul,
.research-chat-thread .markdown-body p,
.research-chat-thread .markdown-body ul {
  margin: 0;
}

.research-summary-content p + p,
.research-summary-content p + ul,
.research-summary-content ul + p,
.research-chat-thread .markdown-body p + p,
.research-chat-thread .markdown-body p + ul,
.research-chat-thread .markdown-body ul + p {
  margin-top: 12px;
}

.research-summary-content h1 + p,
.research-summary-content h2 + p,
.research-summary-content h3 + p,
.research-chat-thread .markdown-body h1 + p,
.research-chat-thread .markdown-body h2 + p,
.research-chat-thread .markdown-body h3 + p {
  margin-top: 8px;
}

.research-summary-content h1 {
  font-size: 1.14rem;
}

.research-summary-content h2 {
  font-size: 1.02rem;
}

.research-inline-output-list .research-output-chip {
  width: min(260px, 100%);
  border-color: var(--line);
  background: var(--bg);
}

.research-chat-thread {
  display: grid;
  gap: 14px;
  margin-top: 4px;
  padding-top: 0;
}

.research-chat-thread .message.user {
  width: min(75%, 620px);
}

.research-studio-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
  padding: 14px 16px;
}

.research-studio-tool {
  min-height: 68px;
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) 18px;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--panel-2);
  padding: 10px;
  text-align: left;
  font: inherit;
  cursor: pointer;
}

.research-studio-tool:hover {
  border-color: rgba(61, 220, 151, 0.35);
  background: rgba(61, 220, 151, 0.08);
}

.research-studio-tool span {
  overflow-wrap: anywhere;
  font-size: 0.84rem;
  font-weight: 650;
}

.research-studio-tool i:first-child {
  color: var(--accent);
}

.research-studio-tool .research-studio-plus,
.research-studio-tool .research-studio-chevron {
  color: var(--quiet);
}

.research-studio-tool .research-studio-plus {
  display: none;
}

.research-studio-saved {
  border-top: 1px solid var(--line);
  padding-top: 14px;
}

.research-studio-saved h3 {
  font-size: 0.86rem;
}

.research-studio-panel.collapsed {
  align-items: stretch;
}

.research-studio-panel.collapsed header {
  min-height: 58px;
  height: 58px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 14px 16px;
}

.research-studio-panel.collapsed header > div {
  display: none;
}

.research-studio-panel.collapsed .research-studio-grid,
.research-studio-panel.collapsed .research-studio-saved {
  display: grid;
}

.research-studio-panel.collapsed .research-studio-grid {
  grid-template-columns: 1fr;
  gap: 10px;
  padding: 14px 9px;
}

.research-studio-panel.collapsed .research-studio-tool,
.research-studio-panel.collapsed .research-studio-output {
  width: 40px;
  min-height: 40px;
  height: 40px;
  grid-template-columns: 1fr;
  place-items: center;
  gap: 0;
  padding: 0;
  border-radius: var(--radius);
}

.research-studio-panel.collapsed .research-studio-tool span,
.research-studio-panel.collapsed .research-studio-tool .research-studio-chevron,
.research-studio-panel.collapsed .research-studio-output > span:last-child,
.research-studio-panel.collapsed .research-studio-saved h3 {
  display: none;
}

.research-studio-panel.collapsed .research-studio-tool i:first-child,
.research-studio-panel.collapsed .research-artifact-icon {
  font-size: 1rem;
}

.research-studio-panel.collapsed .research-studio-tool .research-studio-plus {
  display: block;
  position: absolute;
  right: 6px;
  bottom: 5px;
  font-size: 0.7rem;
}

.research-studio-panel.collapsed .research-studio-tool {
  position: relative;
}

.research-studio-panel.collapsed .research-studio-saved {
  gap: 10px;
  justify-items: center;
  padding: 14px 9px;
}

.research-studio-panel.collapsed .research-studio-saved .research-empty-note {
  display: none;
}

.research-studio-panel.collapsed .research-artifact-icon {
  width: 100%;
  height: 100%;
  background: transparent;
}

@media (max-width: 1180px) {
  #shell-view-chat.research-chat-view,
  #shell-view-chat.research-chat-view.research-sources-collapsed,
  #shell-view-chat.research-chat-view.research-studio-collapsed,
  #shell-view-chat.research-chat-view.research-sources-collapsed.research-studio-collapsed {
    grid-template-columns: minmax(220px, 280px) 1px minmax(360px, 1fr);
  }

  #shell-view-chat.research-chat-view .composer {
    grid-column: 3;
  }

  .research-workspace {
    grid-template-columns: minmax(220px, 280px) 1px minmax(360px, 1fr);
  }

  .research-workspace.sources-collapsed,
  .research-workspace.studio-collapsed,
  .research-workspace.sources-collapsed.studio-collapsed {
    grid-template-columns: minmax(220px, 280px) 1px minmax(360px, 1fr);
  }

  .research-studio-panel {
    grid-column: 1 / -1;
    border-top: 1px solid var(--line);
  }

  .research-resize-handle.studio {
    display: none;
  }

  .research-panel.collapsed {
    min-height: 58px;
  }

  .research-panel.collapsed header {
    min-height: 58px;
    display: flex;
    justify-items: stretch;
  }

  .research-panel.collapsed header > div {
    display: block;
  }

  .research-sources-panel.collapsed::before,
  .research-sources-panel.collapsed::after {
    position: static;
    transform: none;
    align-self: center;
  }
}

@media (max-width: 820px) {
  #shell-view-chat.research-chat-view,
  #shell-view-chat.research-chat-view.research-sources-collapsed,
  #shell-view-chat.research-chat-view.research-studio-collapsed,
  #shell-view-chat.research-chat-view.research-sources-collapsed.research-studio-collapsed {
    grid-template-columns: minmax(0, 1fr);
    padding: 0;
  }

  #shell-view-chat.research-chat-view .composer {
    grid-column: 1;
    margin: 0 12px 12px;
  }

  .chat-log.research-chat-log {
    padding: 12px 0 8px;
  }

  .research-workspace {
    grid-template-columns: minmax(0, 1fr);
  }

  .research-workspace.sources-collapsed,
  .research-workspace.studio-collapsed,
  .research-workspace.sources-collapsed.studio-collapsed {
    grid-template-columns: minmax(0, 1fr);
  }

  .research-center-panel {
    min-height: 0;
  }

  .research-resize-handle {
    display: none;
  }

  .research-center-scroll {
    padding-bottom: 144px;
  }
}

.scroll-latest-button {
  position: absolute;
  z-index: 4;
  width: 34px;
  height: 34px;
  display: inline-grid;
  place-items: center;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  color: var(--ink);
  background: var(--panel);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.32);
  cursor: pointer;
  font: inherit;
  line-height: 1;
}

.scroll-latest-button:hover {
  border-color: rgba(61, 220, 151, 0.5);
  background: var(--panel-2);
}

#chat-jump-latest {
  left: 50%;
  bottom: 126px;
  transform: translateX(-50%);
}

.scroll-latest-button[hidden] {
  display: none;
}

.message {
  display: grid;
  line-height: 1.5;
}

.message + .message.agent {
  margin-top: 10px;
}

.message.user {
  width: 75%;
  justify-self: end;
  margin-left: 25%;
}

.message.agent {
  width: 100%;
  justify-self: start;
}

.message-body {
  white-space: pre-wrap;
}

.message.user .message-body {
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-raised-panel-fill);
}

.user-message-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  min-height: 22px;
  margin-top: 6px;
  color: var(--muted);
  font-size: 0.76rem;
  opacity: 0;
  transition: opacity 120ms ease;
}

.message.user:hover .user-message-actions,
.message.user:focus-within .user-message-actions {
  opacity: 1;
}

.user-message-actions button {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 999px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.user-message-actions button:hover,
.user-message-actions button:focus-visible {
  color: var(--ink);
  background: var(--panel);
  outline: none;
}

.user-message-actions button.copied {
  color: #62d26f;
  background: rgba(98, 210, 111, 0.14);
  box-shadow: 0 0 0 3px rgba(98, 210, 111, 0.12), 0 0 18px rgba(98, 210, 111, 0.35);
  animation: userCopyGlow 650ms ease;
}

@keyframes userCopyGlow {
  0% {
    transform: scale(0.92);
  }
  45% {
    transform: scale(1.08);
  }
  100% {
    transform: scale(1);
  }
}

.user-message-edit-form {
  display: grid;
  gap: 12px;
}

.user-message-edit-form textarea {
  width: 100%;
  min-height: 86px;
  padding: 0;
  border: 0;
  resize: vertical;
  color: var(--ink);
  background: transparent;
  font: inherit;
  line-height: 1.5;
}

.user-message-edit-form textarea:focus {
  outline: none;
}

.user-message-edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.user-message-edit-actions button {
  min-height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--ink);
  background: var(--panel);
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}

.user-message-edit-actions button[type='submit'] {
  border-color: var(--ink);
  color: var(--bg);
  background: var(--ink);
}

.user-message-edit-actions button:hover,
.user-message-edit-actions button:focus-visible {
  border-color: var(--muted);
  outline: none;
}

.message-attachments {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 6px;
}

.message-attachments span,
.attachment-chip {
  min-height: 26px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: var(--panel);
  font-size: 0.78rem;
}

.message.agent .message-body {
  color: var(--ink);
}

.message.agent .message-body b,
.message.agent .message-body strong,
.research-summary-content b,
.research-summary-content strong,
.run-answer b,
.run-answer strong {
  color: var(--ink-strong);
}

.coordinator-voice {
  max-width: 860px;
}

.run-feedback-note {
  max-width: 860px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 0.9rem;
}

.run-feedback-note .run-answer {
  color: var(--ink);
  font-size: 0.95rem;
}

.run-answer {
  display: grid;
  gap: 10px;
  max-width: 860px;
}

.research-summary-card .run-answer {
  width: 100%;
  max-width: none;
}

.run-answer h1,
.run-answer h2,
.run-answer h3,
.run-answer p,
.run-answer ul {
  margin: 0;
}

.run-answer h1 {
  font-size: 1.02rem;
}

.run-answer h2 {
  margin-top: 4px;
  font-size: 0.98rem;
}

.run-answer h3 {
  font-size: 0.92rem;
}

.run-answer ul {
  padding-left: 19px;
}

.run-answer code {
  padding: 1px 4px;
  border-radius: 5px;
  background: var(--panel-2);
}

.run-answer-meta {
  margin: 10px 0 0;
  color: var(--quiet);
  font-size: 0.78rem;
}

.compact-approval-status {
  margin-top: 4px;
  font-size: 0.72rem;
}

.compact-work-summary {
  margin-top: 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--panel) 78%, black);
}

.compact-work-summary .compact-work-summary-head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  justify-content: initial;
  gap: 8px;
  padding: 12px;
}

.compact-work-summary-icon {
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  color: var(--quiet);
  background: var(--panel-2);
}

.compact-work-summary-title {
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: flex-start;
  gap: 5px 8px;
  text-align: left;
}

.compact-work-summary-title strong {
  font-size: 0.88rem;
  line-height: 1.2;
}

.compact-work-summary-title strong,
.compact-work-summary-title small {
  min-width: 0;
}

.compact-work-summary-title small {
  flex-basis: 100%;
  color: var(--quiet);
  font-size: 0.72rem;
}

.compact-work-summary-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.compact-work-summary-actions .quiet-button {
  margin: 0;
}

.compact-work-summary-files {
  display: grid;
  padding: 0;
}

.compact-work-summary .run-file-change-row {
  border-top: 0;
  padding: 8px 12px;
}

.compact-work-summary-more {
  display: flex;
  flex-direction: column;
}

.compact-work-summary-more summary {
  order: 2;
  min-height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 8px 12px;
  color: var(--text);
  background: var(--line);
  font-size: 0.84rem;
  font-weight: 650;
  cursor: pointer;
  list-style: none;
}

.compact-work-summary-hidden-files {
  order: 1;
  display: grid;
}

.compact-work-summary-more summary::-webkit-details-marker {
  display: none;
}

.compact-work-summary-more summary i {
  color: var(--quiet);
  font-size: 0.72rem;
}

.compact-work-summary-collapse-label,
.compact-work-summary-collapse-icon,
.compact-work-summary-more[open] .compact-work-summary-more-label,
.compact-work-summary-more[open] .compact-work-summary-expand-icon {
  display: none;
}

.compact-work-summary-more[open] .compact-work-summary-collapse-label,
.compact-work-summary-more[open] .compact-work-summary-collapse-icon {
  display: inline-flex;
}

.approval-handoff-clean {
  display: grid;
  gap: 8px;
}

.approval-handoff-clean p {
  margin: 0;
}

.approval-handoff-clean strong {
  color: var(--text);
  font-size: 0.84rem;
}

.approval-handoff-files {
  margin-top: 0;
}

.conversation-draft-summary {
  margin-top: 10px;
}

.conversation-draft-summary .run-file-changes {
  display: grid;
  gap: 7px;
  margin-top: 0;
  border: 0;
  border-radius: 0;
  overflow: visible;
  background: transparent;
}

.conversation-draft-file-row {
  width: 100%;
  min-width: 0;
  max-width: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.025);
}

.conversation-draft-file-row span:first-child {
  min-width: 0;
  max-width: none;
}

.conversation-draft-file-row small {
  color: var(--quiet);
  font-size: 0.72rem;
}

.coordinator-turn-card {
  max-width: 860px;
  margin-top: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.028);
}

.coordinator-turn-card summary {
  min-height: 34px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  cursor: pointer;
  color: var(--muted);
  font-size: 0.82rem;
  user-select: none;
}

.coordinator-turn-card summary > span:first-child {
  color: var(--muted);
  font-weight: 400;
}

.coordinator-turn-summary {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  color: var(--quiet);
}

.coordinator-turn-summary span,
.coordinator-turn-chip {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 7px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.16);
  font-size: 0.72rem;
}

.coordinator-turn-chip.ok {
  color: var(--muted);
  border-color: var(--line);
  font-weight: 400;
}

.coordinator-turn-chip.warn,
.coordinator-turn-section.warn h4 {
  color: var(--muted);
  font-weight: 400;
}

.coordinator-turn-body {
  display: grid;
  gap: 10px;
  padding: 0 10px 10px;
}

.coordinator-turn-section {
  display: grid;
  gap: 6px;
}

.coordinator-turn-section h4,
.coordinator-turn-section p {
  margin: 0;
}

.coordinator-turn-section h4 {
  color: var(--quiet);
  font-size: 0.72rem;
  font-weight: 400;
  text-transform: uppercase;
}

.coordinator-turn-ref-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.coordinator-turn-ref {
  min-height: 28px;
  max-width: 100%;
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel-2);
  color: var(--muted);
  font: inherit;
  font-size: 0.78rem;
  overflow-wrap: anywhere;
  text-align: left;
  cursor: pointer;
}

.coordinator-turn-ref:hover {
  border-color: rgba(125, 211, 252, 0.42);
  color: var(--ink);
}

.coordinator-turn-section p,
.coordinator-turn-row small {
  color: var(--muted);
  font-size: 0.82rem;
}

.coordinator-turn-row {
  display: grid;
  grid-template-columns: minmax(110px, 0.24fr) minmax(0, 1fr);
  gap: 10px;
  padding: 6px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.coordinator-turn-row span {
  color: var(--muted);
  font-size: 0.82rem;
  font-weight: 400;
  overflow-wrap: anywhere;
}

.coordinator-turn-row b,
.coordinator-turn-row strong,
.coordinator-turn-chip {
  color: var(--muted);
  font-weight: 400;
}

.coordinator-turn-row small {
  overflow-wrap: anywhere;
}

.coordinator-turn-git-files {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 6px;
}

.coordinator-turn-git-files span {
  max-width: 100%;
  padding: 2px 6px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.18);
  color: var(--quiet);
  font-size: 0.72rem;
}

.coordinator-turn-git-output {
  margin-top: 6px;
}

.coordinator-turn-git-output summary {
  min-height: 0;
  padding: 0;
  color: var(--quiet);
  font-size: 0.76rem;
}

.coordinator-turn-git-output pre {
  max-height: 180px;
  margin: 6px 0 0;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  overflow: auto;
  background: rgba(0, 0, 0, 0.22);
  color: var(--muted);
  font-size: 0.74rem;
}

.run-terminal-summary {
  display: grid;
  gap: 8px;
  margin: 0 0 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.035);
}

.run-terminal-summary.failed {
  border-color: rgba(255, 108, 108, 0.28);
  background: rgba(255, 108, 108, 0.07);
}

.run-terminal-summary.ready {
  border-color: rgba(61, 220, 151, 0.24);
  background: rgba(61, 220, 151, 0.07);
}

.run-terminal-summary-head {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.run-terminal-summary-head > span {
  display: inline-flex;
  width: 24px;
  height: 24px;
  align-items: center;
  justify-content: center;
  color: var(--accent);
}

.run-terminal-summary.failed .run-terminal-summary-head > span {
  color: var(--danger);
}

.run-terminal-summary-head strong {
  display: block;
  color: var(--ink);
  font-size: 0.9rem;
}

.run-terminal-summary-head p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.35;
}

.run-terminal-summary ul {
  margin: 0;
  padding-left: 32px;
  color: var(--quiet);
  font-size: 0.78rem;
  line-height: 1.35;
}

.message.agent.system .message-body {
  color: var(--muted);
}

.message.pending {
  margin-top: 12px;
  margin-bottom: 4px;
}

.message.pending .pending-status-body {
  display: grid;
  gap: 6px;
  max-width: 860px;
  color: var(--muted);
  font-size: 0.95rem;
  font-weight: 400;
  line-height: 1.5;
}

.dashboard-system-notices {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 80;
  display: grid;
  gap: 8px;
  width: min(360px, calc(100vw - 32px));
  pointer-events: none;
}

.dashboard-system-notice {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(17, 22, 31, 0.96);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.28);
  color: var(--muted);
  font-size: 0.86rem;
  line-height: 1.4;
}

.dashboard-system-notice.closing {
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.message.pending .message-body {
  color: var(--muted);
}

.conversation-runtime-timeline-shell {
  margin: 8px 0 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: color-mix(in srgb, var(--panel) 74%, black);
}

.conversation-runtime-timeline-shell.coordinator-progress-timeline {
  margin: 6px 0 10px;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.conversation-runtime-timeline-shell > summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  color: var(--muted);
  cursor: pointer;
  font-size: 0.78rem;
  list-style: none;
}

.conversation-runtime-timeline-shell.coordinator-progress-timeline > summary {
  padding: 2px 0 6px;
}

.conversation-runtime-timeline-shell > summary::-webkit-details-marker {
  display: none;
}

.conversation-runtime-timeline-shell > summary::before {
  content: "";
  width: 6px;
  height: 6px;
  border: solid currentColor;
  border-width: 0 1px 1px 0;
  transform: rotate(-45deg);
  transition: transform 0.14s ease;
}

.conversation-runtime-timeline-shell[open] > summary::before {
  transform: rotate(45deg);
}

.conversation-runtime-timeline-shell > summary strong {
  margin-left: auto;
  color: var(--quiet);
  font-size: 0.72rem;
  font-weight: 600;
}

.conversation-runtime-timeline-shell .conversation-runtime-timeline {
  padding: 0 10px 10px;
}

.conversation-runtime-timeline-shell.coordinator-progress-timeline .conversation-runtime-timeline {
  padding: 0;
}

.conversation-runtime-timeline-inline {
  display: grid;
  gap: 6px;
  margin: 8px 0 12px;
}

.conversation-runtime-timeline-inline > header {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 0.78rem;
}

.conversation-runtime-timeline-inline > header strong {
  color: var(--quiet);
  font-size: 0.72rem;
  font-weight: 600;
}

.conversation-runtime-timeline {
  display: grid;
  gap: 6px;
}

.runtime-event .message-body {
  padding: 4px 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--muted);
  font-size: 0.82rem;
}

.runtime-event-header {
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: normal;
}

.runtime-event .runtime-event-header strong {
  color: var(--muted);
  font-weight: 400;
}

.runtime-event .runtime-event-header i {
  color: var(--muted);
  width: 1em;
  text-align: center;
}

.runtime-event-header span {
  margin-left: auto;
  color: var(--quiet);
  font-size: 0.74rem;
}

.runtime-event p {
  margin: 4px 0 0;
  white-space: normal;
}

.runtime-event-context-docs {
  display: grid;
  gap: 3px;
  margin: 5px 0 0 24px;
  padding: 0;
  list-style: none;
  color: var(--quiet);
  font-size: 0.76rem;
}

.runtime-event-context-docs li {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.runtime-event-context-docs strong {
  color: var(--muted);
  font-weight: 500;
}

.runtime-event-detail {
  margin-top: 6px;
  white-space: normal;
}

.runtime-event-detail summary {
  cursor: pointer;
  color: var(--quiet);
  font-size: 0.74rem;
  font-weight: 400;
}

.runtime-event-detail pre {
  max-height: 240px;
  overflow: auto;
  margin: 6px 0 0;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.24);
  color: var(--muted);
  font-size: 0.74rem;
  white-space: pre-wrap;
}

.conversation-runtime-timeline-inline .runtime-event.failed .runtime-event-header i,
.conversation-runtime-timeline-shell .runtime-event.failed .runtime-event-header i,
.runtime-event.failed .runtime-event-header i {
  color: var(--danger);
}

.conversation-runtime-timeline-inline .runtime-event.completed .runtime-event-header i,
.conversation-runtime-timeline-shell .runtime-event.completed .runtime-event-header i,
.runtime-event.completed .runtime-event-header i {
  color: var(--success);
}

.planning-interview-card {
  display: grid;
  gap: 12px;
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(17, 22, 31, 0.74);
}

.planning-interview-card header,
.planning-interview-question,
.planning-interview-options {
  display: grid;
  gap: 8px;
}

.planning-interview-card header span {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  color: var(--accent);
  font-size: 0.74rem;
  font-weight: 850;
  text-transform: uppercase;
}

.planning-interview-card header strong,
.planning-interview-question b {
  color: var(--ink-strong);
}

.planning-interview-card header p,
.planning-interview-question p,
.planning-interview-options small {
  margin: 0;
  color: var(--muted);
}

.planning-interview-options {
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
}

.planning-interview-options button {
  min-width: 0;
  display: grid;
  gap: 5px;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.36);
  text-align: left;
  cursor: pointer;
}

.planning-interview-options button:hover,
.planning-interview-options button:focus-visible {
  border-color: rgba(61, 220, 151, 0.4);
  background: rgba(61, 220, 151, 0.08);
  outline: none;
}

.planning-interview-options button span {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.planning-interview-options em {
  padding: 1px 6px;
  border-radius: 999px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
  font-size: 0.66rem;
  font-style: normal;
  font-weight: 850;
}

.thinking-indicator {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  color: inherit;
  font: inherit;
  font-weight: inherit;
  line-height: inherit;
}

.thinking-indicator i {
  width: 4px;
  height: 4px;
  display: inline-block;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.35;
  animation: thinkingPulse 1.15s infinite ease-in-out;
}

.thinking-indicator i:nth-child(3) {
  animation-delay: 0.15s;
}

.thinking-indicator i:nth-child(4) {
  animation-delay: 0.3s;
}

@keyframes thinkingPulse {
  0%, 80%, 100% {
    opacity: 0.25;
    transform: translateY(0);
  }
  40% {
    opacity: 0.85;
    transform: translateY(-2px);
  }
}

.pre-run-checklist {
  display: grid;
  gap: 6px;
  margin-top: 10px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(17, 22, 31, 0.82);
}

.pre-run-checklist-meta {
  color: var(--quiet);
  font-size: 0.74rem;
}

.pre-run-checklist-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 10px;
  align-items: start;
  padding: 7px 8px;
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.025);
}

.pre-run-checklist-item span {
  color: var(--ink);
  font-weight: 650;
}

.pre-run-checklist-item strong {
  color: var(--quiet);
  font-size: 0.72rem;
  text-transform: uppercase;
}

.pre-run-checklist-item p {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--muted);
  font-size: 0.8rem;
}

.pre-run-checklist-item.requires-approval strong {
  color: var(--warn);
}

.pre-run-checklist-item.blocked strong {
  color: var(--danger);
}

.run-separator {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  width: 100%;
  margin: 18px 0 2px;
  color: var(--quiet);
  font-size: 0.78rem;
}

.run-separator::before,
.run-separator::after {
  content: "";
  height: 1px;
  background: var(--line);
}
`;

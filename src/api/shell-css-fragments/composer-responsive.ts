export const SHELL_COMPOSER_RESPONSIVE_CSS = `
.composer {
  position: relative;
  z-index: 3;
  align-self: end;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  width: min(920px, calc(100% - 24px));
  margin: 0 auto 34px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--appearance-panel-fill);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.24);
}

.composer.drag-active {
  border-color: rgba(61, 220, 151, 0.72);
  box-shadow: 0 0 0 1px rgba(61, 220, 151, 0.32), 0 18px 48px rgba(0, 0, 0, 0.24);
}

.attachment-tray {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.attachment-tray[hidden] {
  display: none;
}

.attachment-preview-chip {
  position: relative;
  width: 82px;
  height: 82px;
  display: block;
  padding: 0;
  overflow: hidden;
  border-radius: 8px;
  background: rgba(10, 13, 20, 0.92);
}

.attachment-preview-trigger {
  width: 100%;
  height: 100%;
  display: block;
  padding: 0;
  border: 0;
  border-radius: 8px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.attachment-preview-trigger:hover,
.attachment-preview-trigger:focus-visible {
  color: var(--ink);
  box-shadow: inset 0 0 0 1px rgba(61, 220, 151, 0.44);
  outline: none;
}

.attachment-preview-thumb {
  position: absolute;
  inset: 6px 6px 20px;
  display: grid;
  place-items: center;
  border-radius: 5px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.045);
}

.attachment-preview-chip-image .attachment-preview-thumb {
  inset: 6px;
}

.attachment-preview-thumb img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}

.attachment-preview-file-icon {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.12);
  font-size: 1rem;
}

.attachment-preview-name {
  position: absolute;
  left: 7px;
  right: 7px;
  bottom: 5px;
  color: var(--ink);
  font-size: 0.65rem;
  font-weight: 650;
  line-height: 1.1;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-remove-button {
  position: absolute;
  top: 3px;
  right: 3px;
  z-index: 2;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 999px;
  color: rgba(30, 30, 34, 0.9);
  background: rgba(255, 255, 255, 0.96);
  font-size: 0.84rem;
  font-weight: 800;
  line-height: 18px;
  box-shadow: 0 2px 7px rgba(0, 0, 0, 0.28);
}

.attachment-preview-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: end center;
  padding: 24px 24px 116px;
  background: rgba(3, 6, 12, 0.36);
}

.attachment-preview-window {
  width: min(640px, calc(100vw - 32px));
  max-height: min(560px, calc(100vh - 140px));
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(20, 24, 32, 0.98);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.42);
  overflow: hidden;
}

.attachment-preview-window header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
}

.attachment-preview-window header span {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.attachment-preview-window header i {
  color: var(--accent);
}

.attachment-preview-window header b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink);
  font-size: 0.86rem;
  font-weight: 650;
}

.attachment-preview-window header button {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.attachment-preview-window header button:hover,
.attachment-preview-window header button:focus-visible {
  color: var(--ink);
  background: rgba(255, 255, 255, 0.07);
  outline: none;
}

.attachment-preview-meta {
  padding: 7px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.055);
  color: var(--quiet);
  font-size: 0.74rem;
}

.attachment-preview-body {
  min-height: 180px;
  overflow: auto;
  background: rgba(6, 9, 15, 0.42);
}

.attachment-preview-body p {
  margin: 0;
  padding: 18px;
  color: var(--muted);
  font-size: 0.84rem;
}

.attachment-preview-body pre {
  margin: 0;
  padding: 14px;
  color: var(--ink);
  font-size: 0.78rem;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.attachment-preview-body img,
.attachment-preview-body video,
.attachment-preview-body iframe {
  display: block;
  width: 100%;
  max-height: min(430px, calc(100vh - 250px));
  border: 0;
  object-fit: contain;
}

.attachment-preview-body audio {
  width: calc(100% - 28px);
  margin: 18px 14px;
}

.attachment-preview-body iframe {
  height: min(430px, calc(100vh - 250px));
  background: white;
}

.chat-queue-tray {
  display: grid;
  gap: 5px;
}

.chat-queue-tray[hidden] {
  display: none;
}

.chat-queue-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 6px;
  align-items: center;
  padding: 6px 7px;
  border: 1px solid rgba(61, 220, 151, 0.18);
  border-radius: 7px;
  color: var(--muted);
  background: rgba(61, 220, 151, 0.055);
  font-size: 0.76rem;
}

.chat-queue-item span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-queue-item button {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.chat-queue-item button:hover,
.chat-queue-item button:focus-visible {
  color: var(--ink);
  background: rgba(255, 255, 255, 0.06);
  outline: none;
}

.attachment-chip button {
  color: var(--quiet);
  background: transparent;
  cursor: pointer;
}

.attachment-chip button:hover {
  color: var(--ink);
}

.attachment-chip .attachment-remove-button {
  color: rgba(30, 30, 34, 0.9);
  background: rgba(255, 255, 255, 0.96);
}

.attachment-chip .attachment-remove-button:hover,
.attachment-chip .attachment-remove-button:focus-visible {
  color: rgba(12, 14, 20, 0.96);
  background: #ffffff;
  outline: none;
}

.attach-button {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: var(--muted);
  background: transparent;
  font-size: 1.1rem;
  line-height: 1;
  cursor: pointer;
}

.attach-button:hover {
  color: var(--ink);
  background: var(--panel-2);
}

.composer textarea {
  min-height: 58px;
  max-height: 180px;
  resize: none;
  border: 0;
  outline: 0;
  color: var(--ink);
  background: transparent;
  line-height: 1.45;
  font-size: 0.93rem;
}

.composer textarea::placeholder {
  color: var(--quiet);
  font-size: 0.86rem;
}

.composer.planning-mode > textarea,
.composer.planning-mode > .composer-bar {
  display: none;
}

.planning-interview-composer {
  display: grid;
  gap: 10px;
}

.planning-interview-composer[hidden] {
  display: none;
}

.planning-interview-composer header {
  display: grid;
  gap: 4px;
}

.planning-interview-composer header span {
  color: var(--accent);
  font-size: 0.72rem;
  font-weight: 850;
  text-transform: uppercase;
}

.planning-interview-composer header strong {
  color: var(--ink-strong);
}

.planning-interview-composer header p,
.planning-interview-composer small {
  margin: 0;
  color: var(--muted);
}

.planning-interview-answer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 8px;
}

.planning-interview-answer-grid button,
.planning-interview-write-in-panel button {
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

.planning-interview-answer-grid button:hover,
.planning-interview-answer-grid button:focus-visible,
.planning-interview-write-in-panel button:hover,
.planning-interview-write-in-panel button:focus-visible {
  border-color: rgba(61, 220, 151, 0.4);
  background: rgba(61, 220, 151, 0.08);
  outline: none;
}

.planning-interview-answer-grid span {
  display: flex;
  gap: 6px;
  align-items: center;
}

.planning-interview-answer-grid em {
  padding: 1px 6px;
  border-radius: 999px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
  font-size: 0.66rem;
}

.planning-interview-write-in-panel {
  display: grid;
  gap: 8px;
}

.planning-interview-write-in-panel textarea {
  display: block;
  min-height: 82px;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.36);
  resize: vertical;
}

.planning-interview-write-in-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.composer-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 30px;
}

.composer-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.composer-bar > .attach-button {
  flex: 0 0 auto;
}

.mic-button,
.send-button {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  cursor: pointer;
}

.coordinator-provider-control,
.coordinator-model-control,
.coordinator-permission-control {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 30px;
}

.coordinator-provider-select,
.coordinator-model-select,
.coordinator-permission-select {
  height: 30px;
  padding: 0 18px 0 0;
  border: 0;
  border-radius: 0;
  color: var(--muted);
  background: transparent;
  font-size: 0.78rem;
  outline: none;
  cursor: pointer;
  appearance: none;
  -webkit-appearance: none;
  text-overflow: ellipsis;
}

.coordinator-provider-select {
  width: 76px;
}

.coordinator-model-select {
  width: 122px;
}

.coordinator-permission-control {
  margin-left: 4px;
  margin-right: auto;
}

.coordinator-permission-select {
  width: 128px;
}

.coordinator-permission-select[data-permission-tone="default"] {
  color: var(--muted);
}

.coordinator-permission-select[data-permission-tone="auto"] {
  color: #5ea5ff;
}

.coordinator-permission-select[data-permission-tone="full"] {
  color: var(--warn);
}

.coordinator-model-control {
  margin-right: 12px;
}

.coordinator-provider-select:hover,
.coordinator-provider-select:focus,
.coordinator-model-select:hover,
.coordinator-model-select:focus,
.coordinator-permission-select:hover,
.coordinator-permission-select:focus {
  color: var(--ink);
}

.coordinator-provider-select:focus-visible,
.coordinator-model-select:focus-visible,
.coordinator-permission-select:focus-visible {
  box-shadow: 0 1px 0 var(--accent);
}

.coordinator-provider-select:disabled,
.coordinator-model-select:disabled,
.coordinator-permission-select:disabled {
  opacity: 0.58;
  cursor: wait;
}

.coordinator-select-caret {
  position: absolute;
  right: 5px;
  width: 5px;
  height: 5px;
  border-right: 1.25px solid var(--muted);
  border-bottom: 1.25px solid var(--muted);
  transform: translateY(-1px) rotate(45deg);
  pointer-events: none;
}

.coordinator-provider-control:hover .coordinator-select-caret,
.coordinator-provider-select:focus + .coordinator-select-caret,
.coordinator-model-control:hover .coordinator-model-caret,
.coordinator-model-select:focus + .coordinator-model-caret,
.coordinator-permission-control:hover .coordinator-permission-caret,
.coordinator-permission-select:focus + .coordinator-permission-caret {
  border-color: var(--ink);
}

.mic-button {
  display: grid;
  place-items: center;
  color: var(--muted);
  background: transparent;
}

.mic-button svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.mic-button:hover {
  color: var(--ink);
  background: var(--panel-2);
}

.mic-button.recording {
  color: var(--accent);
  background: rgba(61, 220, 151, 0.12);
}

.send-button {
  color: var(--accent-ink);
  background: var(--accent);
  font-size: 0.95rem;
  font-weight: 800;
}

.send-button:disabled {
  opacity: 0.55;
  cursor: wait;
}

.send-button.stop-mode {
  color: #fff7ed;
  background: var(--danger);
}

.send-button.stop-mode:disabled {
  opacity: 0.78;
  cursor: wait;
}

.composer-git-status {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: -22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--quiet);
  font-size: 0.76rem;
  line-height: 1;
  pointer-events: none;
}

.composer-git-status[hidden] {
  display: none;
}

.composer-git-status b,
.composer-git-status span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 650;
}

.composer-git-counts {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.composer-git-metrics {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  min-width: 0;
}

.composer-git-counts span:first-child {
  margin-right: 8px;
}

.composer-run-tokens {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
}

.composer-run-tokens i {
  color: var(--accent);
  font-size: 0.72rem;
}

.composer-git-status .git-additions {
  color: var(--accent);
}

.composer-git-status .git-deletions {
  color: var(--danger);
}

.empty-panel {
  width: min(520px, calc(100vw - 320px));
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
  text-align: center;
}

@media (max-width: 760px) {
  .shell {
    grid-template-columns: 1fr;
  }

  .shell.inspector-open {
    grid-template-columns: 1fr;
  }

  .shell-nav {
    min-height: auto;
    grid-template-columns: auto 1fr;
    grid-template-rows: auto auto;
    align-items: center;
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }

  .shell-nav nav {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    min-width: 0;
    overflow: hidden;
  }

  .nav-toggle {
    display: none;
  }

  .nav-button {
    width: auto;
    min-height: 34px;
    padding: 0 10px;
    white-space: nowrap;
  }

  .reference-link {
    display: none;
  }

  .session-nav {
    grid-column: 1 / -1;
    max-height: 32vh;
    padding: 8px 0 0;
    overflow: auto;
  }

  .workspace {
    height: calc(100vh - 81px);
  }

  .chat-log,
  .composer,
  .empty-panel {
    width: calc(100vw - 28px);
  }

  .chat-log {
    width: 100%;
    padding: 24px 14px 28px;
  }

  .composer {
    margin-bottom: 14px;
  }

  .settings-shell {
    padding: 18px 14px;
    gap: 20px;
  }

  .automation-screen,
  .workflow-library-shell {
    padding: 18px 14px;
  }

  .settings-category-grid {
    gap: 22px;
  }

  .settings-category-cards {
    grid-template-columns: 1fr;
  }

  .settings-detail-head {
    grid-template-columns: 36px minmax(0, 1fr);
  }

  .settings-detail-actions {
    grid-column: 1 / -1;
    justify-content: flex-end;
  }

  .settings-detail-form:not(.connectors-settings-form) {
    grid-template-columns: 1fr;
  }

  .approval-process-builder-grid {
    grid-template-columns: 1fr;
  }

  .secret-editor-grid {
    grid-template-columns: 1fr;
  }

  .automation-editor-grid,
  .automation-launcher-grid,
  .automation-schedule-grid,
  .audio-settings-grid,
  .audio-usage-grid,
  .audio-session-card {
    grid-template-columns: 1fr;
  }

  .approval-process-builder > header,
  .approval-process-list > header,
  .secret-editor-panel > header,
  .secrets-inventory-panel > header,
  .automation-template-gallery > header,
  .automation-editor-panel > header,
  .automation-inventory-panel > header,
  .audio-control-panel > header,
  .audio-usage-panel > header,
  .audio-provider-builder > header,
  .audio-sessions-panel > header {
    display: grid;
  }

  .automation-inventory-actions,
  .automation-filter-bar {
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .connectors-settings-form {
    grid-template-columns: 1fr;
  }

  .workflow-builder {
    grid-template-columns: 1fr;
  }

  .workflow-canvas-panel > header {
    grid-template-columns: 1fr;
  }

  .workflow-canvas {
    min-height: 480px;
  }

  .workflow-action-panel {
    position: absolute;
    left: 12px;
    right: 12px;
    width: auto;
  }

  .workflow-action-groups {
    grid-template-columns: 1fr;
  }

  .workflow-node {
    width: min(280px, calc(100vw - 68px));
  }

  .coordinator-provider-select {
    width: 66px;
  }

  .coordinator-model-select {
    width: 96px;
  }

  .coordinator-permission-select {
    width: 102px;
  }

  .coordinator-model-control {
    margin-right: 8px;
  }

  .artifact-panel {
    position: fixed;
    inset: 0 0 0 auto;
    width: min(92vw, var(--artifact-width));
    z-index: 10;
    box-shadow: -18px 0 44px rgba(0, 0, 0, 0.35);
  }

  .shell.inspector-available:not(.inspector-open) .artifact-panel {
    position: relative;
    inset: auto;
    width: 48px;
    box-shadow: none;
  }

  .agent-row {
    grid-template-columns: 1fr auto;
    align-items: start;
  }

  .agent-row-action,
  .agent-row-status {
    grid-column: 1 / -1;
  }

  .agent-row-status {
    justify-self: start;
  }
}

@media (max-width: 560px) {
  .coordinator-provider-control {
    display: none;
  }

  .coordinator-model-select,
  .coordinator-permission-select {
    width: 34px;
    color: transparent;
  }
}`;

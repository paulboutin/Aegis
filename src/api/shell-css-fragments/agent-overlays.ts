export const SHELL_AGENT_OVERLAYS_CSS = `
.agent-settings {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(12, 15, 20, 0.55);
}

.agent-settings-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.agent-settings-head span {
  color: var(--quiet);
  font-size: 0.74rem;
  text-transform: uppercase;
}

.agent-settings-head p {
  margin-top: 4px;
  color: var(--muted);
  font-size: 0.84rem;
  overflow-wrap: anywhere;
}

.profile-settings-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 10px;
}

.settings-field {
  position: relative;
  display: grid;
  align-self: start;
  gap: 5px;
  color: var(--quiet);
  font-size: 0.74rem;
  text-transform: uppercase;
}

.settings-field.wide,
.settings-actions,
.settings-error {
  grid-column: 1 / -1;
}

.profile-settings-form input,
.profile-settings-form select,
.profile-settings-form textarea {
  min-width: 0;
  width: 100%;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  outline: 0;
  padding: 8px 9px;
  color: var(--ink);
  background: var(--panel);
  font: inherit;
  font-size: 0.88rem;
  text-transform: none;
}

.profile-settings-form textarea {
  resize: vertical;
}

.quiet-button {
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.quiet-button:hover {
  color: var(--ink);
  background: var(--panel-2);
}

.settings-submit {
  justify-self: end;
}

.settings-submit:disabled {
  opacity: 0.6;
  cursor: wait;
}

.settings-notice,
.settings-error {
  padding: 9px 10px;
  border-radius: var(--radius);
  font-size: 0.84rem;
  line-height: 1.4;
}

.settings-notice {
  border: 1px solid rgba(61, 220, 151, 0.35);
  color: var(--accent);
  background: rgba(61, 220, 151, 0.08);
}

.settings-error {
  border: 1px solid rgba(255, 107, 107, 0.35);
  color: var(--danger);
  background: rgba(255, 107, 107, 0.08);
}

.settings-overlay {
  position: fixed;
  top: 82px;
  left: max(24px, calc(50vw - 380px));
  z-index: 140;
  width: min(760px, calc(100vw - 48px));
  max-height: calc(100vh - 116px);
  overflow: visible;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: #10141b;
  box-shadow: 0 18px 56px rgba(0, 0, 0, 0.46);
}

.settings-overlay[hidden] {
  display: none;
}

.agent-chat-overlay {
  position: fixed;
  inset: 72px max(24px, calc(50vw - 390px)) auto max(24px, calc(50vw - 390px));
  z-index: 150;
  width: min(780px, calc(100vw - 48px));
  max-height: calc(100vh - 104px);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: #10141b;
  box-shadow: 0 20px 64px rgba(0, 0, 0, 0.5);
}

.agent-chat-overlay[hidden] {
  display: none;
}

.agent-chat-dialog {
  position: relative;
  display: grid;
  grid-template-rows: auto auto auto minmax(180px, 1fr) auto;
  max-height: calc(100vh - 104px);
  padding: 14px;
  gap: 12px;
}

.agent-chat-context,
.agent-chat-blocker,
.agent-chat-closed {
  display: grid;
  gap: 5px;
  padding: 10px 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.025);
  line-height: 1.4;
}

.agent-chat-context strong {
  font-size: 0.92rem;
}

.agent-chat-context span,
.agent-chat-closed {
  color: var(--muted);
  font-size: 0.84rem;
}

.agent-chat-blocker {
  border-color: rgba(255, 196, 87, 0.38);
  background: rgba(255, 196, 87, 0.08);
}

.agent-chat-blocker strong {
  color: var(--warn);
}

.agent-chat-blocker span {
  color: var(--ink);
  font-size: 0.86rem;
}

.agent-chat-messages {
  min-height: 180px;
  max-height: min(440px, 46vh);
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(0, 0, 0, 0.2);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.agent-chat-jump-latest {
  left: 50%;
  bottom: 124px;
  transform: translateX(-50%);
}

.agent-chat-message {
  display: grid;
  gap: 4px;
  max-width: none;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.agent-chat-message span {
  color: var(--quiet);
  font-size: 0.7rem;
}

.agent-chat-message p {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 0.88rem;
  line-height: 1.5;
}

.agent-chat-message.agent {
  align-self: flex-start;
}

.agent-chat-message.user {
  align-self: flex-end;
  width: min(75%, 720px);
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel-2);
}

.agent-chat-message.blocked {
  color: var(--warn);
}

.agent-chat-form {
  display: grid;
  gap: 8px;
}

.agent-chat-queue {
  display: grid;
  gap: 5px;
}

.agent-chat-form div {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.agent-chat-mic,
.agent-chat-primary {
  width: 32px;
  height: 32px;
  display: inline-grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: transparent;
  cursor: pointer;
  font: inherit;
  line-height: 1;
}

.agent-chat-mic:hover,
.agent-chat-primary:hover {
  color: var(--ink);
  border-color: rgba(61, 220, 151, 0.45);
  background: rgba(61, 220, 151, 0.08);
}

.agent-chat-primary {
  color: var(--danger);
}

.agent-chat-primary.ready {
  color: var(--accent);
}

.agent-chat-primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.agent-chat-form textarea {
  width: 100%;
  min-height: 74px;
  resize: vertical;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  outline: 0;
  padding: 9px 10px;
  color: var(--ink);
  background: var(--panel);
  font: inherit;
}

.agent-chat-form div {
  justify-content: flex-end;
}

.settings-dialog {
  display: grid;
  gap: 14px;
  padding: 14px;
}

.settings-dialog-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: start;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}

.settings-dialog-head[data-agent-chat-drag-handle],
.settings-dialog-head[data-settings-overlay-drag-handle] {
  cursor: grab;
  user-select: none;
}

.settings-dialog-head[data-agent-chat-drag-handle]:active,
.settings-dialog-head[data-settings-overlay-drag-handle]:active {
  cursor: grabbing;
}

.settings-dialog-head p,
.settings-dialog-head h3,
.settings-dialog-head span {
  margin: 0;
}

.settings-dialog-head p {
  color: var(--quiet);
  font-size: 0.72rem;
  text-transform: uppercase;
}

.settings-dialog-head h3 {
  margin-top: 4px;
  font-size: 1rem;
}

.settings-dialog-head span {
  display: block;
  margin-top: 4px;
  color: var(--quiet);
  font-size: 0.72rem;
  overflow-wrap: anywhere;
}

.settings-field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.settings-field-head > div {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.settings-field-head span {
  color: var(--quiet);
  font-size: 0.74rem;
  text-transform: uppercase;
}

.settings-field-head small {
  color: var(--muted);
  font-size: 0.68rem;
  line-height: 1.25;
  text-transform: none;
}

.settings-checklist {
  position: relative;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
}

.settings-checklist[open] {
  z-index: 50;
}

.settings-checklist summary {
  min-height: 36px;
  display: flex;
  align-items: center;
  padding: 0 9px;
  color: var(--ink);
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-transform: none;
}

.settings-checklist div {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 51;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 7px;
  max-height: 190px;
  overflow: auto;
  padding: 8px 9px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: #11161f;
  box-shadow: 0 16px 42px rgba(0, 0, 0, 0.42);
}

.settings-checklist label {
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 7px;
  min-width: 0;
  color: var(--muted);
  font-size: 0.78rem;
  text-transform: none;
}

.settings-checklist input[type="checkbox"] {
  flex: 0 0 auto;
  width: 13px;
  min-width: 13px;
  height: 13px;
  margin: 0;
  padding: 0;
  accent-color: var(--accent);
}

.settings-checklist label span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-checklist-copy {
  display: grid;
  gap: 2px;
}

.settings-checklist-copy b,
.settings-checklist-copy small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-checklist-copy b {
  color: var(--ink);
  font-size: 0.78rem;
  font-weight: 650;
}

.settings-checklist-copy small {
  color: var(--quiet);
  font-size: 0.7rem;
}

.settings-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.code-block {
  margin: 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: #0c0f14;
  color: #d8dee9;
  overflow: auto;
  line-height: 1.5;
  tab-size: 2;
}

.syntax-keyword {
  color: #7dd3fc;
}

.syntax-string {
  color: #b8e986;
}

.syntax-comment {
  color: #7b8494;
}

.syntax-number {
  color: #f4b860;
}
`;

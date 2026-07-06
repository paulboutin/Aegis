export const SHELL_AGENT_WORKSTREAM_CSS = `
.agent-workstream {
  display: grid;
  width: 100%;
  margin-top: 10px;
}

.agent-workstream summary {
  min-height: 28px;
  display: flex;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  color: var(--muted);
  font-size: 0.82rem;
  cursor: pointer;
}

.agent-workstream summary:hover {
  color: var(--ink);
}

.agent-workstream-rows {
  display: grid;
  gap: 3px;
  margin-top: 5px;
}

.agent-row {
  min-height: 40px;
  display: grid;
  grid-template-columns: minmax(100px, 0.58fr) auto minmax(180px, 1fr) minmax(84px, 0.32fr) auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  padding: 7px 8px;
  border-radius: var(--radius);
  color: var(--muted);
  font-size: 0.84rem;
  line-height: 1.45;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.agent-row:hover {
  color: var(--ink);
  background: var(--panel-2);
}

.agent-row.pending {
  cursor: default;
}

.agent-row.pending:hover {
  color: var(--muted);
  background: transparent;
}

.agent-row-identity {
  min-width: 0;
  display: grid;
  gap: 2px;
}

.agent-row strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink);
  font-weight: 650;
}

.agent-row-model {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--quiet);
  font-size: 0.76rem;
}

.agent-row-time,
.agent-row-files,
.agent-row-status {
  color: var(--quiet);
  font-size: 0.78rem;
}

.agent-row-work,
.agent-row-action,
.agent-row-files {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-row-work {
  display: grid;
  gap: 4px;
}

.agent-row-action,
.agent-row-tail {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-row-action {
  color: var(--ink);
  font-size: 0.84rem;
  font-weight: 400;
  line-height: 1.45;
}

.agent-row.running .agent-row-tail {
  background: linear-gradient(90deg, var(--quiet) 0%, var(--ink) 42%, var(--quiet) 84%);
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: agent-workstream-text-shimmer 2.4s linear infinite;
}

.agent-row.running .agent-row-tail {
  animation-delay: 0.18s;
}

.agent-row-tail {
  color: var(--quiet);
  font-size: 0.84rem;
  font-weight: 400;
  line-height: 1.45;
}

.agent-row-status {
  justify-self: end;
}

@keyframes agent-workstream-text-shimmer {
  from {
    background-position: 120% 0;
  }
  to {
    background-position: -120% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-row.running .agent-row-tail {
    animation: none;
    background: none;
    color: var(--quiet);
  }
}

.message-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.artifact-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.inspector-action-row {
  flex-basis: 100%;
  display: flex;
  margin-top: 2px;
}

.file-button,
.panel-icon {
  min-height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius);
  color: var(--ink);
  cursor: pointer;
}

.file-button {
  padding: 0 10px;
  border: 1px solid var(--line);
  background: var(--panel);
}

.file-button:hover {
  border-color: var(--line-strong);
  background: var(--panel-2);
}

.file-button.danger {
  color: var(--danger);
}

.panel-icon {
  width: 32px;
  height: 32px;
  border: 1px solid transparent;
  background: transparent;
}

.panel-icon:hover {
  border-color: var(--line);
  background: var(--panel-2);
}

.nav-toggle {
  margin-left: auto;
}

.shell.nav-collapsed .nav-toggle {
  width: 24px;
  height: 24px;
  margin-left: 0;
  color: var(--ink);
}

.pill-link {
  min-height: 30px;
  display: inline-flex;
  align-items: center;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--panel);
  text-decoration: none;
}
`;

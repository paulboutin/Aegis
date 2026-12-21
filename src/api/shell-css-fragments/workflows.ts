export const SHELL_WORKFLOW_CSS = `
.workflows-view.active-view {
  overflow: hidden;
}

.workflow-screen,
.workflow-screen-shell {
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.workflow-screen-shell {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background: var(--bg);
}

.workflow-library-shell {
  grid-template-rows: auto;
  align-content: start;
  height: 100%;
  padding: 32px;
  box-sizing: border-box;
  overflow: auto;
}

.workflow-builder {
  min-height: 620px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  min-width: 0;
  position: relative;
}

.workflow-builder-sidebar,
.workflow-node-settings-sheet,
.workflow-canvas-panel {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
}

.workflow-builder-sidebar,
.workflow-node-settings-sheet {
  display: grid;
  align-content: start;
  gap: 14px;
  padding: 14px;
}

.workflow-builder-section {
  display: grid;
  gap: 10px;
}

.workflow-builder-section h4,
.workflow-node-settings-sheet h4,
.workflow-canvas-panel h4 {
  margin: 0;
  font-size: 0.9rem;
  letter-spacing: 0;
}

.workflow-template-list,
.workflow-tool-palette {
  display: grid;
  gap: 8px;
}

.workflow-template-button,
.workflow-tool-card {
  display: grid;
  gap: 4px;
  width: 100%;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.24);
  text-align: left;
  cursor: pointer;
}

.workflow-template-button:hover,
.workflow-template-button.active,
.workflow-tool-card:hover {
  border-color: var(--line-strong);
  background: var(--panel-2);
}

.workflow-template-button small,
.workflow-tool-card small,
.workflow-canvas-panel p,
.workflow-node-settings-sheet p {
  color: var(--quiet);
  line-height: 1.35;
}

.workflow-canvas-panel {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  overflow: hidden;
}

.workflow-canvas-panel > header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(180px, 260px);
  gap: 12px;
  align-items: start;
  padding: 14px;
  border-bottom: 1px solid var(--line);
}

.workflow-canvas-panel > header label,
.workflow-node-settings-sheet label,
.workflow-node-settings-sheet .workflow-settings-field,
.workflow-node-settings-sheet .workflow-schedule-days-control {
  display: grid;
  gap: 6px;
  color: var(--muted);
  font-size: 0.78rem;
}

.workflow-canvas-panel input,
.workflow-node-settings-sheet select,
.workflow-node-settings-sheet input,
.workflow-node-settings-sheet textarea {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45);
  outline: none;
}

.workflow-canvas-panel input,
.workflow-node-settings-sheet select,
.workflow-node-settings-sheet input {
  height: 36px;
  padding: 0 10px;
}

.workflow-node-settings-sheet select[multiple] {
  height: 118px;
  padding: 8px;
}

.workflow-node-settings-sheet textarea {
  min-height: 96px;
  resize: vertical;
  padding: 10px;
}

.workflow-node-settings-sheet .workflow-raw-json-field {
  gap: 6px;
}

.workflow-raw-json-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.workflow-raw-json-header > span {
  min-width: 0;
}

.workflow-raw-json-copy {
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  border-radius: 6px;
  color: var(--muted);
  background: rgba(9, 10, 12, 0.45);
  cursor: pointer;
}

.workflow-raw-json-copy:hover,
.workflow-raw-json-copy.copied {
  color: var(--accent);
  border-color: rgba(61, 220, 151, 0.42);
  background: rgba(61, 220, 151, 0.08);
}

.workflow-url-path-control {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.45);
  overflow: hidden;
}

.workflow-url-path-control > span {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding: 0 10px;
  border-right: 1px solid var(--line);
  color: var(--quiet);
  font-size: 0.78rem;
  white-space: nowrap;
  background: rgba(255, 255, 255, 0.03);
}

.workflow-node-settings-sheet .workflow-url-path-control input {
  border: 0;
  border-radius: 0;
  background: transparent;
}

.workflow-trigger-instructions {
  display: grid;
  gap: 6px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.24);
}

.workflow-trigger-instructions b {
  color: var(--ink);
}

.workflow-trigger-instructions p {
  margin: 0;
  line-height: 1.4;
}

.workflow-gmail-setup {
  display: grid;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.workflow-gmail-app {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  min-height: 38px;
}

.workflow-gmail-app span,
.workflow-gmail-setup label > span {
  color: var(--quiet);
  font-size: 0.75rem;
  font-weight: 700;
}

.workflow-gmail-app b {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  justify-self: start;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--panel-2);
}

.workflow-gmail-account-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 8px;
  align-items: center;
}

.workflow-agent-gmail-tool-settings .workflow-gmail-account-row {
  grid-template-columns: minmax(0, 1fr) auto;
}

.workflow-gmail-account-row button {
  min-height: 34px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--ink);
  background: var(--panel-2);
  cursor: pointer;
}

.workflow-gmail-account-row button:hover {
  border-color: var(--accent);
}

.workflow-gmail-scope-list {
  display: grid;
  gap: 8px;
}

.workflow-gmail-scope-list > span {
  color: var(--quiet);
  font-size: 0.75rem;
  font-weight: 700;
}

.workflow-gmail-scope-option {
  display: grid;
  grid-template-columns: auto 18px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 48px;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.2);
  cursor: pointer;
}

.workflow-gmail-scope-option:has(input:checked) {
  border-color: rgba(61, 220, 151, 0.45);
  background: rgba(61, 220, 151, 0.08);
}

.workflow-gmail-scope-option input {
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
}

.workflow-gmail-scope-option > i {
  grid-column: 2;
  color: var(--muted);
}

.workflow-gmail-scope-option span {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.workflow-gmail-scope-option b {
  color: var(--ink);
  font-size: 0.82rem;
}

.workflow-gmail-scope-option small {
  color: var(--quiet);
  line-height: 1.3;
}

.workflow-agent-tool-config {
  display: grid;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.workflow-agent-tool-config header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 0 0 8px;
  border-bottom: 1px solid var(--line);
}

.workflow-agent-tool-config header span,
.workflow-agent-tool-config header button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.workflow-agent-tool-config header span {
  min-width: 0;
  color: var(--ink);
  font-weight: 750;
}

.workflow-agent-tool-config header button {
  min-height: 30px;
  min-width: max-content;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--ink);
  background: var(--panel-2);
  white-space: nowrap;
  cursor: pointer;
}

.workflow-agent-tool-config header button.copied {
  border-color: rgba(56, 211, 159, 0.45);
  color: var(--success);
}

.workflow-gmail-format-config textarea[readonly] {
  min-height: 132px;
  font-family: var(--mono);
  font-size: 12px;
  line-height: 1.45;
}

.workflow-output-variables {
  display: grid;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.workflow-output-variables b {
  color: var(--ink);
  font-size: 0.78rem;
}

.workflow-output-variables > div {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.workflow-output-variables code {
  max-width: 100%;
  padding: 4px 7px;
  border: 1px solid rgba(61, 220, 151, 0.24);
  border-radius: 6px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.08);
  overflow-wrap: anywhere;
  font-size: 0.72rem;
}

.workflow-mapping-fallbacks,
.workflow-gmail-operation-fields {
  display: grid;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.18);
}

.workflow-mapping-fallbacks summary,
.workflow-gmail-operation-fields summary {
  cursor: pointer;
  color: var(--ink);
  font-weight: 750;
}

.workflow-gmail-scope-list.compact .workflow-gmail-scope-option {
  min-height: 42px;
}

.workflow-gmail-scope-field {
  display: grid;
  gap: 7px;
}

.workflow-gmail-scope-field > span {
  color: var(--quiet);
  font-size: 0.75rem;
  font-weight: 700;
}

.workflow-gmail-scope-checklist {
  background: rgba(9, 10, 12, 0.28);
}

.workflow-gmail-scope-checklist div {
  max-height: 300px;
}

.workflow-gmail-scope-checklist label {
  align-items: flex-start;
}

.workflow-gmail-scope-checklist label span {
  display: grid;
  gap: 2px;
  white-space: normal;
}

.workflow-gmail-scope-checklist label b {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--ink);
  font-size: 0.78rem;
}

.workflow-gmail-scope-checklist label small {
  color: var(--quiet);
  font-size: 0.72rem;
  line-height: 1.25;
}

.workflow-library {
  display: grid;
  gap: 18px;
}

.workflow-library-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.workflow-library-hero h4,
.workflow-library-hero p,
.workflow-library-section h4,
.workflow-library-section p {
  margin: 0;
}

.workflow-library-hero h4 {
  font-size: 1.05rem;
}

.workflow-library-hero p,
.workflow-library-section p {
  color: var(--muted);
  line-height: 1.35;
}

.workflow-library-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

.workflow-library-section {
  display: grid;
  gap: 12px;
}

.workflow-library-section header {
  display: grid;
  gap: 4px;
}

.workflow-library-section-header {
  align-items: end;
  grid-template-columns: minmax(0, 1fr) auto;
}

.workflow-library-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 10px;
}

.workflow-library-card {
  position: relative;
  min-width: 0;
}

.workflow-library-card.active::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 1;
  padding: 1px;
  border-radius: var(--radius);
  background: linear-gradient(115deg, rgba(57, 67, 83, 0.18), rgba(146, 156, 173, 0.7), rgba(57, 67, 83, 0.18));
  background-size: 220% 100%;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  animation: workflow-active-border 7s linear infinite;
  pointer-events: none;
}

@keyframes workflow-active-border {
  from {
    background-position: 0% 50%;
  }
  to {
    background-position: 220% 50%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .workflow-library-card.active::before {
    animation: none;
  }
}

.workflow-library-card > .workflow-library-open,
.workflow-library-card > button[data-workflow-open-id],
.workflow-library-card > button[data-workflow-apply-built-in-template] {
  width: 100%;
  min-height: 106px;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--appearance-panel-fill);
  text-align: left;
  cursor: pointer;
}

.workflow-library-card > .workflow-library-open:hover,
.workflow-library-card > button[data-workflow-open-id]:hover,
.workflow-library-card > button[data-workflow-apply-built-in-template]:hover {
  border-color: var(--line-strong);
  background: var(--appearance-raised-panel-fill);
}

.workflow-library-card.active > .workflow-library-open,
.workflow-library-card.active > button[data-workflow-open-id] {
  border-color: var(--line);
  background: var(--appearance-panel-fill);
}

.workflow-library-card.active > .workflow-library-open:hover,
.workflow-library-card.active > button[data-workflow-open-id]:hover {
  border-color: var(--line-strong);
  background: var(--appearance-raised-panel-fill);
}

.workflow-library-card > .workflow-library-open,
.workflow-library-card > button[data-workflow-open-id],
.workflow-library-card > button[data-workflow-apply-built-in-template] {
  padding-right: 14px;
}

.workflow-library-card > .workflow-library-run,
.workflow-library-card > button[data-workflow-run-library-id] {
  position: absolute;
  top: 9px;
  right: 128px;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 999px;
  color: #7dd3fc;
  background: rgba(14, 165, 233, 0.08);
  font-size: 0.78rem;
  cursor: pointer;
}

.workflow-library-card > .workflow-library-run:hover,
.workflow-library-card > .workflow-library-run:focus-visible,
.workflow-library-card > button[data-workflow-run-library-id]:hover,
.workflow-library-card > button[data-workflow-run-library-id]:focus-visible {
  color: #bae6fd;
  outline: none;
}

.workflow-library-card > .workflow-library-status,
.workflow-library-card > button[data-workflow-active-toggle-id] {
  position: absolute;
  top: 9px;
  right: 40px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: rgba(9, 10, 12, 0.34);
  font-size: 0.72rem;
  font-weight: 800;
  cursor: pointer;
}

.workflow-library-card > .workflow-library-status.active,
.workflow-library-card > button[data-workflow-active-toggle-id].active {
  border-color: rgba(61, 220, 151, 0.38);
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
}

.workflow-library-card > .workflow-library-status:hover,
.workflow-library-card > button[data-workflow-active-toggle-id]:hover {
  border-color: var(--line-strong);
  color: var(--ink);
}

.workflow-library-card > .workflow-library-delete,
.workflow-library-card > button[data-workflow-delete-id] {
  position: absolute;
  top: 9px;
  right: 10px;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 7px;
  color: var(--quiet);
  background: transparent;
  cursor: pointer;
}

.workflow-library-card > .workflow-library-delete:hover,
.workflow-library-card > .workflow-library-delete:focus-visible,
.workflow-library-card > button[data-workflow-delete-id]:hover,
.workflow-library-card > button[data-workflow-delete-id]:focus-visible {
  color: var(--danger);
  background: rgba(255, 92, 122, 0.1);
  outline: none;
}

.workflow-library-card.template > .workflow-library-open,
.workflow-library-card.template > button[data-workflow-apply-built-in-template],
.workflow-library-card.template > button[data-workflow-open-runtime-template] {
  border-style: dashed;
}

.workflow-library-card.runtime-template > .workflow-library-open,
.workflow-library-card.runtime-template > button[data-workflow-open-runtime-template] {
  border-style: solid;
}

.workflow-library-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(61, 220, 151, 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(61, 220, 151, 0.08);
}

.workflow-library-card > .workflow-library-open > span:last-child,
.workflow-library-card > button[data-workflow-open-id] > span:last-child,
.workflow-library-card > button[data-workflow-apply-built-in-template] > span:last-child {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.workflow-library-card > .workflow-library-open > .workflow-library-copy,
.workflow-library-card > button[data-workflow-open-id] > .workflow-library-copy {
  width: 100%;
}

.workflow-library-card > .workflow-library-open b,
.workflow-library-card > button[data-workflow-open-id] b,
.workflow-library-card > button[data-workflow-apply-built-in-template] b {
  display: block;
  overflow: hidden;
  color: var(--ink);
  font-size: 0.95rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-library-card > .workflow-library-open b,
.workflow-library-card > button[data-workflow-open-id] b {
  max-width: calc(100% - 136px);
}

.workflow-library-card > .workflow-library-open small,
.workflow-library-card > .workflow-library-open em,
.workflow-library-card > button[data-workflow-open-id] small,
.workflow-library-card > button[data-workflow-open-id] em,
.workflow-library-card > button[data-workflow-apply-built-in-template] small,
.workflow-library-card > button[data-workflow-apply-built-in-template] em {
  color: var(--muted);
  font-size: 0.78rem;
  font-style: normal;
  line-height: 1.3;
}

.workflow-library-card > .workflow-library-open em,
.workflow-library-card > button[data-workflow-open-id] em,
.workflow-library-card > button[data-workflow-apply-built-in-template] em {
  color: var(--quiet);
}

.workflow-library-card > .workflow-library-validation-badge {
  position: absolute;
  top: 63px;
  left: 20px;
  width: auto;
  min-width: 28px;
  max-width: 36px;
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 3px 5px;
  border: 0;
  border-radius: 999px;
  color: #fbbf24;
  background: rgba(245, 158, 11, 0.08);
  font-size: 0.66rem;
  font-weight: 800;
  line-height: 1;
  white-space: nowrap;
  pointer-events: none;
}

.workflow-library-empty {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 16px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.2);
}

.workflow-library-empty > i {
  color: var(--quiet);
  font-size: 1.2rem;
}

.workflow-library-empty b,
.workflow-library-empty p {
  margin: 0;
}

.workflow-library-empty b {
  color: var(--ink);
}

@media (max-width: 760px) {.workflow-library-hero {
    align-items: stretch;
    flex-direction: column;
  }

  .workflow-library-actions {
    justify-content: flex-start;
  }

  .workflow-library-section-header {
    align-items: stretch;
    grid-template-columns: 1fr;
  }
}

.workflow-canvas {
  position: relative;
  min-height: 520px;
  overflow: auto;
  overscroll-behavior: contain;
  background:
    linear-gradient(rgba(39, 47, 61, 0.36) 1px, transparent 1px),
    linear-gradient(90deg, rgba(39, 47, 61, 0.36) 1px, transparent 1px);
  background-size: 28px 28px;
}

.workflow-canvas.space-pan-ready {
  cursor: grab;
}

.workflow-canvas.space-pan-ready button,
.workflow-canvas.space-pan-ready [data-workflow-node-id] {
  cursor: grab;
}

.workflow-canvas.panning,
.workflow-canvas.panning button,
.workflow-canvas.panning [data-workflow-node-id] {
  cursor: grabbing;
  user-select: none;
}

.workflow-canvas-content {
  position: relative;
  width: var(--workflow-canvas-width, 1800px);
  height: var(--workflow-canvas-height, 1200px);
  min-width: 100%;
  min-height: 100%;
}

.workflow-canvas-stage {
  position: absolute;
  inset: 0 auto auto 0;
  width: var(--workflow-canvas-base-width, 1800px);
  height: var(--workflow-canvas-base-height, 1200px);
  transform: scale(var(--workflow-canvas-zoom, 1));
  transform-origin: 0 0;
}

.workflow-connectors {
  position: absolute;
  inset: 0;
  width: var(--workflow-canvas-base-width, 1800px);
  height: var(--workflow-canvas-base-height, 1200px);
  pointer-events: none;
}

.workflow-connector-lines {
  z-index: 1;
}

.workflow-connector-arrows {
  z-index: 3;
  pointer-events: none;
}

.workflow-connector-drag-preview {
  z-index: 4;
  pointer-events: none;
}

.workflow-connectors path {
  fill: none;
  stroke: var(--line-strong);
  stroke-width: 2;
  pointer-events: stroke;
  cursor: pointer;
}

.workflow-connector-arrow path {
  fill: var(--accent);
  stroke: none;
}

.workflow-connectors.workflow-connector-arrows .workflow-connector-arrow-path {
  fill: none;
  stroke: transparent;
  stroke-width: 2;
  marker-end: url(#workflow-connector-arrow);
  pointer-events: none;
}

.workflow-connector-lines path.route-failure {
  stroke: #fb7185;
}

.workflow-connector-lines path.route-approval_required {
  stroke: #fbbf24;
}

.workflow-connector-lines path.route-retry {
  stroke: #f59e0b;
  stroke-dasharray: 7 6;
}

.workflow-connector-lines path.route-always {
  stroke: #93c5fd;
}

.workflow-connector-lines path.annotation {
  stroke: var(--muted);
  stroke-dasharray: 2 6;
  stroke-linecap: round;
  opacity: 0.82;
}

.workflow-connectors path:hover,
.workflow-connectors path.selected {
  stroke: var(--accent);
  stroke-width: 3;
}

.workflow-connector-drag-path {
  stroke: var(--accent);
  stroke-width: 3;
  stroke-dasharray: 6 6;
}

.workflow-connector-end-handle {
  position: absolute;
  z-index: 8;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 2px solid var(--accent);
  border-radius: 999px;
  background: var(--panel);
  box-shadow: 0 0 0 5px rgba(61, 220, 151, 0.14);
  cursor: grab;
}

.workflow-connector-end-handle.target {
  border-color: #93c5fd;
  box-shadow: 0 0 0 5px rgba(147, 197, 253, 0.14);
}

.workflow-connector-end-handle:hover,
.workflow-connector-end-handle:focus-visible {
  background: var(--accent);
  outline: none;
}

.workflow-canvas-zoom-controls {
  position: sticky;
  z-index: 95;
  left: 12px;
  top: calc(100% - 58px);
  width: max-content;
  display: inline-grid;
  grid-template-columns: 32px 32px minmax(48px, auto) 32px;
  gap: 4px;
  align-items: center;
  margin: 0 0 -48px 12px;
  padding: 5px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(20, 24, 32, 0.96);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.26);
}

.workflow-canvas-zoom-controls button {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 7px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.workflow-canvas-zoom-controls button:hover,
.workflow-canvas-zoom-controls button:focus-visible {
  color: var(--ink);
  border-color: var(--line);
  background: var(--panel-2);
  outline: none;
}

.workflow-canvas-zoom-controls span {
  min-width: 48px;
  color: var(--muted);
  font-size: 0.76rem;
  font-weight: 760;
  text-align: center;
}

.workflow-connectors path:hover + text,
.workflow-connectors path.selected + text {
  fill: var(--accent);
}

.workflow-connectors text {
  fill: var(--muted);
  font-size: 11px;
  pointer-events: none;
}

.workflow-connector-settings-summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.56);
  color: var(--ink);
}

.workflow-connector-settings-summary span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-connector-settings-summary i {
  color: var(--accent);
}

.workflow-connector-mapping-editor {
  display: grid;
  gap: 8px;
  margin-bottom: 14px;
}

.workflow-connector-mapping-head,
.workflow-connector-mapping-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
  align-items: center;
}

.workflow-connector-mapping-head {
  color: var(--muted);
  font-size: 0.74rem;
  font-weight: 760;
}

.workflow-connector-mapping-editor p {
  margin: 0;
}

.workflow-connector-retry-settings {
  display: grid;
  gap: 10px;
  margin: 14px 0;
  padding: 12px;
  border: 1px solid rgba(245, 158, 11, 0.35);
  border-radius: 8px;
  background: rgba(120, 53, 15, 0.16);
}

.workflow-connector-retry-settings h4,
.workflow-connector-retry-settings p {
  margin: 0;
}

.workflow-node {
  position: absolute;
  z-index: 2;
  width: 156px;
  min-height: 96px;
  display: grid;
  grid-auto-rows: max-content;
  align-content: start;
  gap: 7px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--appearance-panel-fill);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.22);
}

.workflow-node.active {
  border-color: var(--accent);
}

.workflow-node header {
  display: flex;
  position: relative;
  z-index: 4;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.workflow-node header span {
  color: var(--quiet);
  font-size: 0.68rem;
  text-transform: uppercase;
  letter-spacing: 0;
}

.workflow-node header button {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.workflow-node header button:hover {
  color: var(--ink);
  background: var(--panel-2);
}

.workflow-node small {
  color: var(--muted);
  line-height: 1.25;
}

.workflow-canvas-helper-intro {
  position: absolute;
  top: 20px;
  left: clamp(18px, 6vw, 92px);
  z-index: 6;
  width: min(620px, calc(100% - 36px));
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, auto);
  gap: 12px;
  padding: 14px;
  border: 1px solid rgba(61, 220, 151, 0.42);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(20, 24, 32, 0.98);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.26), 0 0 0 1px rgba(255, 255, 255, 0.04);
  transform-origin: center;
}

.workflow-canvas-helper-intro.dismissing {
  animation: workflow-helper-land 520ms cubic-bezier(0.2, 0.84, 0.28, 1) forwards;
  pointer-events: none;
}

.workflow-canvas-helper-head {
  min-width: 0;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  padding-right: 34px;
  cursor: move;
  user-select: none;
}

.workflow-canvas-helper-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(61, 220, 151, 0.36);
  border-radius: 8px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
}

.workflow-canvas-helper-head b {
  display: block;
  margin-bottom: 3px;
}

.workflow-canvas-helper-head p {
  margin: 0;
  color: var(--muted);
  font-size: 0.78rem;
  line-height: 1.35;
}

.workflow-canvas-helper-intro .workflow-composer {
  width: 100%;
  min-height: 0;
  grid-template-rows: minmax(0, 1fr) minmax(62px, auto) auto;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
}

.workflow-canvas-helper-intro .workflow-composer-empty {
  grid-template-rows: minmax(62px, auto) auto;
}

.workflow-canvas-helper-intro .workflow-assist-thread {
  min-height: 0;
  max-height: 220px;
  padding: 0 2px 0 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.workflow-canvas-helper-intro .workflow-composer textarea {
  min-height: 62px;
  max-height: 116px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.2);
}

.workflow-canvas-helper-intro .workflow-composer-bar {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(86px, 1fr) minmax(116px, 1.45fr) 34px 34px;
  gap: 8px;
  align-items: center;
}

.workflow-canvas-helper-intro .workflow-composer-bar .coordinator-provider-control,
.workflow-canvas-helper-intro .workflow-composer-bar .coordinator-model-control,
.workflow-canvas-helper-intro .workflow-provider-select,
.workflow-canvas-helper-intro .workflow-model-select {
  min-width: 0;
  width: 100%;
}

.workflow-canvas-helper-close {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 7px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.workflow-canvas-helper-close:hover {
  color: var(--ink);
  border-color: var(--line);
  background: var(--panel-2);
}

.workflow-canvas-helper-intro.dragging {
  opacity: 0.96;
  box-shadow: 0 24px 58px rgba(0, 0, 0, 0.34), 0 0 0 1px rgba(61, 220, 151, 0.2);
}

.workflow-node-body small {
  min-width: 0;
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-node-contract {
  color: var(--quiet);
}

.workflow-node-settings-sheet header {
  display: grid;
  gap: 4px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}

.workflow-empty-settings {
  display: grid;
  gap: 8px;
  color: var(--muted);
}

.workflow-builder {
  min-height: calc(100vh - 156px);
  grid-template-columns: minmax(0, 1fr);
}

.workflow-builder.workflow-toolbar-pinned {
  grid-template-columns: minmax(0, 1fr) calc(var(--workflow-toolbar-panel-width, 360px) + 58px);
}

.workflow-copilot {
  display: grid;
  gap: 8px;
  margin: 14px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.34);
}

.workflow-copilot header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.workflow-copilot header::before {
  content: "✦";
  color: var(--accent);
}

.workflow-copilot textarea {
  min-height: 72px;
  width: 100%;
  resize: vertical;
  border: 0;
  color: var(--ink);
  background: transparent;
  outline: none;
  line-height: 1.4;
}

.workflow-copilot footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.workflow-remove-tray {
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
  padding: 12px;
  background: rgba(255, 107, 107, 0.06);
}

.workflow-remove-tray p {
  color: var(--quiet);
  font-size: 0.78rem;
  line-height: 1.35;
}

.workflow-canvas {
  min-height: 760px;
  background:
    radial-gradient(circle, rgba(98, 108, 122, 0.34) 1px, transparent 1px);
  background-size: 18px 18px;
}

.workflow-connectors {
  width: var(--workflow-canvas-base-width, 1800px);
  height: var(--workflow-canvas-base-height, 1200px);
}

.workflow-connectors path {
  stroke: var(--accent);
  stroke-opacity: 0.68;
}

.workflow-connectors .workflow-agent-attachment-line {
  stroke: rgba(148, 163, 184, 0.78);
  stroke-dasharray: 3 6;
  stroke-width: 1.6;
  pointer-events: none;
}

.workflow-connectors .workflow-agent-attachment-line.tools {
  stroke: rgba(61, 220, 151, 0.76);
}

.workflow-connectors .workflow-agent-attachment-line.memory {
  stroke: rgba(125, 140, 255, 0.76);
}

.workflow-node {
  width: 280px;
  min-height: 104px;
  cursor: grab;
  user-select: none;
}

.workflow-node.dragging {
  cursor: grabbing;
  opacity: 0.88;
}

.workflow-selection-box {
  position: absolute;
  z-index: 5;
  box-sizing: border-box;
  border: 1px solid rgba(61, 220, 151, 0.88);
  background: rgba(61, 220, 151, 0.12);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  pointer-events: none;
}

.workflow-context-menu {
  position: absolute;
  z-index: 90;
  width: 246px;
  display: grid;
  gap: 6px;
  padding: 7px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: rgba(20, 24, 32, 0.98);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.38);
}

.workflow-context-menu-head {
  min-width: 0;
  display: grid;
  gap: 2px;
  padding: 6px 8px 8px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
}

.workflow-context-menu-head b,
.workflow-context-menu-head span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-context-menu-head b {
  color: var(--ink);
  font-size: 0.84rem;
}

.workflow-context-menu-head span {
  color: var(--muted);
  font-size: 0.73rem;
  font-weight: 650;
}

.workflow-context-menu-section {
  display: grid;
  gap: 2px;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
}

.workflow-context-menu-section:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.workflow-context-menu button {
  min-width: 0;
  min-height: 32px;
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  color: var(--ink);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.workflow-context-menu button:hover,
.workflow-context-menu button:focus-visible {
  border-color: var(--line);
  background: var(--panel-2);
  outline: none;
}

.workflow-context-menu button:disabled {
  cursor: not-allowed;
  opacity: 0.42;
}

.workflow-context-menu i {
  color: var(--muted);
  text-align: center;
}

.workflow-context-menu span {
  min-width: 0;
  overflow: hidden;
  font-size: 0.82rem;
  font-weight: 720;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-node.action {
  border-style: solid;
  border-color: var(--line);
}

.workflow-node.action.draft {
  border-style: dashed;
  border-color: var(--line-strong);
}

.workflow-node.note {
  width: 220px;
  min-height: 118px;
  box-sizing: border-box;
  gap: 3px;
  padding: 9px 10px;
  border-style: dashed;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.18);
  overflow: auto;
}

.workflow-node.note-tone-info {
  border-color: rgba(125, 211, 252, 0.44);
  background: color-mix(in srgb, #12232c var(--appearance-panel-opacity), transparent);
}

.workflow-node.note-tone-warning {
  border-color: rgba(251, 191, 36, 0.48);
  background: color-mix(in srgb, #252114 var(--appearance-panel-opacity), transparent);
}

.workflow-node.note-tone-success {
  border-color: rgba(74, 222, 128, 0.42);
  background: color-mix(in srgb, #122a1e var(--appearance-panel-opacity), transparent);
}

.workflow-node.note-tone-info header span,
.workflow-node.note-tone-info .workflow-node-body small {
  color: #bae6fd;
}

.workflow-node.note-tone-warning header span,
.workflow-node.note-tone-warning .workflow-node-body small {
  color: #f8e7b0;
}

.workflow-node.note-tone-success header span,
.workflow-node.note-tone-success .workflow-node-body small {
  color: #bbf7d0;
}

.workflow-node.note .workflow-node-body {
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
}

.workflow-node.note .workflow-node-body small {
  display: block;
  overflow: visible;
  white-space: normal;
  overflow-wrap: anywhere;
}

.workflow-node.note header div {
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease;
}

.workflow-node.note:hover header div,
.workflow-node.note:focus-within header div,
.workflow-node.note.active header div {
  opacity: 1;
  pointer-events: auto;
}

.workflow-node-resize-handle {
  position: absolute;
  right: 4px;
  bottom: 4px;
  z-index: 5;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 0;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  border-radius: 0;
  color: rgba(255, 255, 255, 0.56);
  background: transparent;
  cursor: nwse-resize;
  opacity: 0;
}

.workflow-node.note:hover .workflow-node-resize-handle,
.workflow-node.note:focus-within .workflow-node-resize-handle,
.workflow-node.note.active .workflow-node-resize-handle {
  opacity: 1;
}

.workflow-node.logic-gate {
  width: 168px;
  min-height: 154px;
  justify-items: center;
  box-sizing: border-box;
  gap: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  overflow: visible;
}

.workflow-node.logic-gate header {
  position: relative;
  width: 116px;
  height: 116px;
  display: grid;
  box-sizing: border-box;
  grid-template-columns: 1fr;
  place-items: center;
  border: 0;
  background: transparent;
  overflow: visible;
  --workflow-logic-border: rgba(61, 220, 151, 0.58);
}

.workflow-node.logic-gate header::before,
.workflow-node.logic-gate header::after {
  content: "";
  position: absolute;
  pointer-events: none;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
}

.workflow-node.logic-gate header::before {
  inset: 0;
  z-index: 0;
  background: var(--workflow-logic-border);
  filter: drop-shadow(0 14px 24px rgba(0, 0, 0, 0.22));
}

.workflow-node.logic-gate header::after {
  inset: 1px;
  z-index: 1;
  background: rgba(20, 24, 32, 0.98);
}

.workflow-node.logic-gate header > * {
  position: relative;
  z-index: 2;
}

.workflow-node.logic-gate header .workflow-node-icon-button {
  width: 42px;
  height: 42px;
  border: 0;
  border-radius: 10px;
  background: rgba(61, 220, 151, 0.13);
  box-shadow: none;
}

.workflow-node.logic-gate header .workflow-node-icon-button i,
.workflow-node.logic-gate header .workflow-node-icon-button .workflow-tool-icon {
  width: 24px;
  height: 24px;
  font-size: 1.08rem;
  line-height: 24px;
}

.workflow-node.logic-gate header .workflow-node-title-button {
  position: absolute;
  top: 122px;
  left: 50%;
  width: 168px;
  min-height: 0;
  display: block;
  transform: translateX(-50%);
  overflow: hidden;
  color: var(--ink);
  font-size: 0.72rem;
  font-weight: 680;
  line-height: 1.22;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
}

.workflow-node.logic-gate header div {
  position: absolute;
  top: 46px;
  right: 4px;
  opacity: 0;
  transition: opacity 0.14s ease;
}

.workflow-node.logic-gate:hover header div,
.workflow-node.logic-gate:focus-within header div,
.workflow-node.logic-gate.active header div {
  opacity: 1;
}

.workflow-node.logic-gate header div button {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  padding: 0;
  border-radius: 5px;
  background: rgba(9, 10, 12, 0.62);
}

.workflow-node.logic-gate header div button i {
  width: 12px;
  height: 12px;
  display: grid;
  place-items: center;
  font-size: 0.78rem;
  line-height: 12px;
}

.workflow-node.logic-gate .workflow-node-body {
  width: 168px;
  display: grid;
  grid-template-columns: 1fr;
  justify-items: center;
  margin-top: 30px;
  text-align: center;
}

.workflow-node.logic-gate .workflow-node-status-spacer,
.workflow-node.logic-gate .workflow-node-status-icon {
  display: none;
}

.workflow-node.logic-gate.active {
  box-shadow: none;
}

.workflow-node.logic-gate.active header {
  --workflow-logic-border: var(--accent);
}

.workflow-node.delay {
  width: 188px;
  min-height: 136px;
  justify-items: center;
  box-sizing: border-box;
  gap: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  overflow: visible;
}

.workflow-node.delay header {
  position: relative;
  width: 156px;
  height: 96px;
  display: grid;
  box-sizing: border-box;
  grid-template-columns: 1fr;
  place-items: center;
  border: 0;
  background: transparent;
  overflow: visible;
  --workflow-delay-border: rgba(56, 189, 248, 0.54);
}

.workflow-node.delay header::before,
.workflow-node.delay header::after {
  content: "";
  position: absolute;
  pointer-events: none;
  clip-path: polygon(16% 0, 84% 0, 100% 50%, 84% 100%, 16% 100%, 0 50%);
}

.workflow-node.delay header::before {
  inset: 0;
  z-index: 0;
  background: var(--workflow-delay-border);
  filter: drop-shadow(0 14px 24px rgba(0, 0, 0, 0.22));
}

.workflow-node.delay header::after {
  inset: 1px;
  z-index: 1;
  background: rgba(20, 24, 32, 0.98);
}

.workflow-node.delay header > * {
  position: relative;
  z-index: 2;
}

.workflow-node.delay header .workflow-node-icon-button {
  width: 42px;
  height: 42px;
  border: 0;
  border-radius: 10px;
  color: #7dd3fc;
  background: rgba(56, 189, 248, 0.13);
  box-shadow: none;
}

.workflow-node.delay header .workflow-node-icon-button i,
.workflow-node.delay header .workflow-node-icon-button .workflow-tool-icon {
  width: 24px;
  height: 24px;
  color: #7dd3fc;
  font-size: 1.08rem;
  line-height: 24px;
}

.workflow-node.delay header .workflow-node-title-button {
  position: absolute;
  top: 104px;
  left: 50%;
  width: 188px;
  min-height: 0;
  display: block;
  transform: translateX(-50%);
  overflow: hidden;
  color: var(--ink);
  font-size: 0.72rem;
  font-weight: 680;
  line-height: 1.22;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
}

.workflow-node.delay header div {
  position: absolute;
  top: 38px;
  right: 10px;
  opacity: 0;
  transition: opacity 0.14s ease;
}

.workflow-node.delay:hover header div,
.workflow-node.delay:focus-within header div,
.workflow-node.delay.active header div {
  opacity: 1;
}

.workflow-node.delay header div button {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  padding: 0;
  border-radius: 5px;
  background: rgba(9, 10, 12, 0.62);
}

.workflow-node.delay header div button i {
  width: 12px;
  height: 12px;
  display: grid;
  place-items: center;
  font-size: 0.78rem;
  line-height: 12px;
}

.workflow-node.delay .workflow-node-body {
  width: 188px;
  display: grid;
  grid-template-columns: 1fr;
  justify-items: center;
  margin-top: 28px;
  text-align: center;
}

.workflow-node.delay .workflow-node-status-spacer,
.workflow-node.delay .workflow-node-status-icon {
  display: none;
}

.workflow-node.delay.active {
  box-shadow: none;
}

.workflow-node.delay.active header {
  --workflow-delay-border: #7dd3fc;
}

.workflow-node.trigger {
  width: 124px;
  min-height: 136px;
  justify-items: center;
  box-sizing: border-box;
  gap: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  overflow: visible;
}

.workflow-node.trigger header {
  position: relative;
  width: 124px;
  height: 96px;
  display: grid;
  box-sizing: border-box;
  grid-template-columns: 1fr;
  place-items: center;
  border: 1px solid rgba(148, 163, 184, 0.62);
  border-radius: 999px 16px 16px 999px;
  background: rgba(20, 24, 32, 0.98);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.22);
}

.workflow-node.trigger header .workflow-node-icon-button {
  width: 48px;
  height: 48px;
  border: 0;
  border-radius: 10px;
  background: rgba(61, 220, 151, 0.13);
  box-shadow: none;
}

.workflow-node.trigger header .workflow-node-icon-button i,
.workflow-node.trigger header .workflow-node-icon-button .workflow-tool-icon {
  width: 26px;
  height: 26px;
  font-size: 1.22rem;
  line-height: 26px;
}

.workflow-node.trigger .workflow-trigger-run-button {
  position: absolute;
  left: -40px;
  top: 50%;
  z-index: 4;
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  color: #7dd3fc;
  background: transparent;
  cursor: pointer;
  transform: translateY(-50%);
}

.workflow-node.trigger .workflow-trigger-run-button i {
  font-size: 1rem;
  line-height: 1;
  -webkit-text-stroke: 1px rgba(30, 64, 175, 0.9);
  filter: drop-shadow(0 0 4px rgba(14, 165, 233, 0.36));
}

.workflow-node.trigger .workflow-trigger-run-button:hover i,
.workflow-node.trigger .workflow-trigger-run-button:focus-visible i {
  color: #bae6fd;
}

.workflow-node.trigger header .workflow-node-title-button {
  position: absolute;
  top: 106px;
  left: 50%;
  width: 152px;
  min-height: 0;
  display: block;
  transform: translateX(-50%);
  overflow: visible;
  color: var(--ink);
  font-size: 0.72rem;
  font-weight: 650;
  line-height: 1.24;
  text-align: center;
  text-overflow: clip;
  white-space: normal;
  pointer-events: none;
}

.workflow-node.trigger header div {
  position: absolute;
  top: 6px;
  right: 6px;
  opacity: 0;
  transition: opacity 0.14s ease;
}

.workflow-node.trigger:hover header div,
.workflow-node.trigger:focus-within header div,
.workflow-node.trigger.active header div {
  opacity: 1;
}

.workflow-node.trigger header div button {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  padding: 0;
  border-radius: 5px;
  background: rgba(9, 10, 12, 0.62);
}

.workflow-node.trigger header div button i {
  width: 12px;
  height: 12px;
  display: grid;
  place-items: center;
  font-size: 0.78rem;
  line-height: 12px;
}

.workflow-node.trigger .workflow-node-body {
  width: 152px;
  display: grid;
  grid-template-columns: 1fr;
  justify-items: center;
  margin-top: 28px;
  text-align: center;
}

.workflow-node.trigger .workflow-node-status-spacer,
.workflow-node.trigger .workflow-node-status-icon {
  display: none;
}

.workflow-node.trigger.active {
  box-shadow: none;
}

.workflow-node.trigger.active header {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px rgba(61, 220, 151, 0.26), 0 14px 32px rgba(0, 0, 0, 0.24);
}

.workflow-node.agent {
  border-color: rgba(61, 220, 151, 0.55);
  min-height: 132px;
  grid-template-rows: max-content minmax(0, 1fr) max-content;
  align-content: stretch;
}

.workflow-node header {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  align-items: center;
}

.workflow-node header div {
  position: absolute;
  top: -4px;
  right: -4px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.workflow-node header button {
  flex: 0 0 auto;
  line-height: 1;
}

.workflow-node header button i {
  display: block;
  line-height: 1;
}

.workflow-node header div button {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  padding: 0;
  border-radius: 5px;
}

.workflow-node header div button i {
  width: 12px;
  height: 12px;
  display: grid;
  place-items: center;
  font-size: 0.78rem;
  line-height: 12px;
}

.workflow-node header .workflow-node-icon-button {
  width: 32px;
  height: 32px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: 1px solid rgba(61, 220, 151, 0.34);
  border-radius: 8px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.13);
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(61, 220, 151, 0.04);
}

.workflow-node header .workflow-node-icon-button i {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  color: var(--accent);
  font-size: 1.05rem;
  line-height: 20px;
}

.workflow-node header .workflow-node-icon-button .workflow-tool-icon {
  width: 20px;
  height: 20px;
  display: inline-grid;
  place-items: center;
  border: 0;
  line-height: 1;
  color: var(--accent);
  background: transparent;
  box-shadow: none;
  opacity: 1;
}

.workflow-node header .workflow-node-icon-button .workflow-tool-icon i {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  text-align: center;
}

.workflow-node header .workflow-node-icon-button:hover {
  border-color: rgba(61, 220, 151, 0.48);
  color: var(--accent);
  background: rgba(61, 220, 151, 0.18);
}

.workflow-node-body {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.workflow-node-status-icon {
  width: 18px;
  height: 18px;
  display: inline-grid;
  place-items: center;
  justify-self: center;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--quiet);
  background: rgba(9, 10, 12, 0.4);
  font-size: 0.68rem;
}

.workflow-node-status-icon i {
  display: block;
  line-height: 1;
}

.workflow-node-status-icon.needs-setup i {
  transform: translateY(1px);
}

.workflow-node-status-spacer {
  width: 18px;
  height: 18px;
  justify-self: center;
}

button.workflow-node-status-icon {
  cursor: pointer;
}

.workflow-node-status-icon.needs-setup,
.workflow-node-status-icon.running {
  color: var(--warn);
  border-color: rgba(247, 200, 106, 0.38);
  background: rgba(247, 200, 106, 0.08);
}

.workflow-node-status-icon.failed {
  color: var(--danger);
  border-color: rgba(255, 107, 107, 0.42);
  background: rgba(255, 107, 107, 0.08);
}

button.workflow-node-status-icon:hover {
  border-color: var(--line-strong);
  background: var(--panel-2);
}

.workflow-agent-ports {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding-top: 0;
}

.workflow-agent-ports button {
  min-width: 0;
  min-height: 30px;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 2px;
  padding: 3px 2px;
  border: 1px solid rgba(61, 220, 151, 0.18);
  border-radius: 5px;
  color: var(--quiet);
  background: rgba(61, 220, 151, 0.08);
  font-size: 0.61rem;
  text-align: center;
  cursor: pointer;
}

.workflow-agent-ports button i {
  font-size: 0.76rem;
}

.workflow-agent-ports button:hover {
  border-color: rgba(61, 220, 151, 0.5);
  color: var(--ink);
  background: rgba(61, 220, 151, 0.14);
}

.workflow-agent-attachment {
  position: absolute;
  z-index: 2;
  width: 96px;
  min-height: 54px;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 5px;
  padding: 0;
  border: 0;
  border-radius: 0;
  color: var(--ink);
  background: transparent;
  text-align: center;
  cursor: pointer;
  box-shadow: none;
}

.workflow-agent-attachment:hover {
  color: var(--accent);
  transform: translateY(-1px);
}

.workflow-agent-attachment span {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  color: var(--accent);
  background: rgba(20, 24, 32, 0.86);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.24);
}

.workflow-agent-attachment:hover span {
  border-color: var(--accent);
  background: rgba(61, 220, 151, 0.12);
}

.workflow-agent-attachment.memory span {
  color: #9aa8ff;
  background: rgba(20, 24, 32, 0.86);
}

.workflow-agent-attachment b {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.74rem;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.52);
}

.workflow-tool-icon img {
  width: 1em;
  height: 1em;
  object-fit: contain;
}

.workflow-node header .workflow-node-icon-button .workflow-tool-icon img {
  width: 100%;
  height: 100%;
  display: block;
}

.workflow-agent-attachment .workflow-tool-icon img {
  width: 1.15em;
  height: 1.15em;
}

.workflow-gmail-app .workflow-tool-icon {
  width: 22px;
  height: 22px;
  border: 0;
  background: transparent;
}

.workflow-add-step-button {
  position: absolute;
  z-index: 2;
  width: 18px;
  height: 18px;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  padding: 0;
  border: 1px solid rgba(61, 220, 151, 0.46);
  border-radius: 50%;
  color: rgba(61, 220, 151, 0.72);
  background: rgba(61, 220, 151, 0.14);
  cursor: pointer;
  opacity: 0.44;
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.2);
  transform: translate(-50%, -50%);
  transition: opacity 120ms ease, background 120ms ease, border-color 120ms ease, color 120ms ease, transform 120ms ease, box-shadow 120ms ease;
}

.workflow-add-step-button.connection {
  opacity: 0;
  pointer-events: none;
}

.workflow-add-step-button.connection.revealed,
.workflow-add-step-button.terminal {
  opacity: 0.44;
  pointer-events: auto;
}

.workflow-add-step-button.connection.revealed {
  opacity: 0.82;
  border-color: rgba(61, 220, 151, 0.72);
  color: var(--accent);
  background: rgba(61, 220, 151, 0.18);
  box-shadow: 0 0 0 4px rgba(61, 220, 151, 0.1), 0 8px 18px rgba(0, 0, 0, 0.22);
}

.workflow-add-step-plus {
  position: relative;
  width: 9px;
  height: 9px;
  display: block;
}

.workflow-add-step-plus::before,
.workflow-add-step-plus::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  display: block;
  border-radius: 999px;
  background: currentColor;
  transform: translate(-50%, -50%);
}

.workflow-add-step-plus::before {
  width: 9px;
  height: 2px;
}

.workflow-add-step-plus::after {
  width: 2px;
  height: 9px;
}

.workflow-add-step-button:hover,
.workflow-add-step-button:focus-visible,
.workflow-add-step-button.connection.revealed:hover,
.workflow-add-step-button.connection.revealed:focus-visible {
  opacity: 1;
  border-color: var(--accent);
  color: var(--accent-ink);
  background: var(--accent);
  box-shadow: 0 10px 20px rgba(0, 0, 0, 0.28);
  transform: translate(-50%, calc(-50% - 1px));
  outline: none;
}

.workflow-canvas [data-workflow-tooltip]::after,
.workflow-canvas [data-workflow-tooltip]::before {
  position: absolute;
  left: 50%;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.workflow-canvas [data-workflow-tooltip]::after {
  content: attr(data-workflow-tooltip);
  z-index: 10000;
  bottom: calc(100% + 10px);
  max-width: 280px;
  padding: 3px 7px;
  border: 1px solid var(--line-strong);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(9, 10, 12, 0.96);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.32);
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.1;
  text-align: left;
  text-transform: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transform: translate(-50%, 4px);
}

.workflow-canvas [data-workflow-tooltip]::before {
  content: "";
  z-index: 10001;
  bottom: calc(100% + 1px);
  border: 5px solid transparent;
  border-top-color: var(--line-strong);
  transform: translate(-50%, 4px);
}

.workflow-canvas [data-workflow-tooltip]:hover::after,
.workflow-canvas [data-workflow-tooltip]:hover::before,
.workflow-canvas [data-workflow-tooltip]:focus-visible::after,
.workflow-canvas [data-workflow-tooltip]:focus-visible::before {
  opacity: 1;
  transform: translate(-50%, 0);
}

.workflow-canvas .workflow-add-step-button[data-workflow-tooltip]:hover,
.workflow-canvas .workflow-add-step-button[data-workflow-tooltip]:focus-visible,
.workflow-canvas .workflow-agent-attachment[data-workflow-tooltip]:hover,
.workflow-canvas .workflow-agent-attachment[data-workflow-tooltip]:focus-visible,
.workflow-canvas .workflow-trigger-run-button[data-workflow-tooltip]:hover,
.workflow-canvas .workflow-trigger-run-button[data-workflow-tooltip]:focus-visible {
  z-index: 10002;
}

.workflow-node:has([data-workflow-tooltip]:hover),
.workflow-node:has([data-workflow-tooltip]:focus-visible) {
  z-index: 1000;
}

.workflow-agent-ports button[data-workflow-tooltip],
.workflow-node header button[data-workflow-tooltip]:not(.workflow-trigger-run-button) {
  position: relative;
}

.workflow-action-panel {
  position: fixed;
  z-index: 80;
  top: 24px;
  right: 24px;
  width: min(640px, calc(100% - 48px));
  max-height: 680px;
  display: grid;
  grid-template-rows: auto auto auto minmax(0, 1fr);
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: rgba(20, 24, 32, 0.98);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.44);
  overflow: hidden;
}

.workflow-action-panel header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: move;
  user-select: none;
}

.workflow-action-panel header button {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.workflow-action-panel header button:hover {
  color: var(--ink);
  background: var(--panel-2);
}

.workflow-action-search {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.42);
}

.workflow-action-search input {
  min-width: 0;
  border: 0;
  color: var(--ink);
  background: transparent;
  outline: none;
}

.workflow-action-picker-note {
  margin: -2px 0 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--quiet);
  background: rgba(9, 10, 12, 0.28);
  font-size: 0.78rem;
  line-height: 1.35;
}

.workflow-action-groups {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  overflow: auto;
}

.workflow-action-groups section {
  display: grid;
  align-content: start;
  gap: 6px;
}

.workflow-action-groups h5 {
  margin: 0 0 4px;
  color: var(--quiet);
  font-size: 0.76rem;
}

.workflow-action-groups button {
  min-width: 0;
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 9px;
  border-radius: var(--radius);
  color: var(--ink);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.workflow-action-groups button:hover {
  background: var(--panel-2);
}

.workflow-action-groups button span {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  color: var(--accent);
}

.workflow-action-groups button b {
  grid-column: 2;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-action-groups button small {
  grid-column: 2;
  color: var(--quiet);
  line-height: 1.3;
}

.workflow-action-panel-port header p {
  margin: 3px 0 0;
  color: var(--quiet);
  line-height: 1.35;
}

.workflow-action-cards {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.workflow-action-panel-memory,
.workflow-action-panel-output {
  width: min(760px, calc(100% - 48px));
}

.workflow-action-panel-memory .workflow-action-cards,
.workflow-action-panel-output .workflow-action-cards {
  grid-template-columns: minmax(0, 1fr);
}

.workflow-action-panel-memory .workflow-action-cards section,
.workflow-action-panel-output .workflow-action-cards section {
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
}

.workflow-action-panel-memory .workflow-action-cards h5,
.workflow-action-panel-output .workflow-action-cards h5 {
  grid-column: 1 / -1;
}

.workflow-action-cards button {
  min-height: 78px;
  align-items: start;
  padding: 12px;
  border: 1px solid var(--line);
  background: rgba(9, 10, 12, 0.2);
}

.workflow-action-panel-memory .workflow-action-cards button,
.workflow-action-panel-output .workflow-action-cards button {
  min-height: 66px;
  padding: 10px;
}

.workflow-action-panel-port .workflow-action-cards button {
  grid-template-columns: 32px minmax(0, 1fr) auto;
}

.workflow-action-panel-port .workflow-action-cards button.selected {
  border-color: rgba(61, 220, 151, 0.48);
  background: rgba(61, 220, 151, 0.08);
}

.workflow-action-panel-port .workflow-action-cards button .workflow-option-check,
.workflow-action-panel-tools .workflow-action-cards button .workflow-tool-check {
  grid-column: 3;
  grid-row: 1 / span 2;
  align-self: center;
  color: var(--accent);
}

.workflow-action-cards button span {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: rgba(61, 220, 151, 0.09);
}

.workflow-action-empty {
  margin: 0;
  padding: 14px;
  color: var(--quiet);
}

.workflow-agent-settings {
  display: grid;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.workflow-runtime-template-note {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(61, 220, 151, 0.06);
}

.workflow-runtime-template-facts {
  display: grid;
  gap: 8px;
  margin: 8px 0;
}

.workflow-runtime-template-facts > div {
  display: grid;
  grid-template-columns: 68px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.workflow-runtime-template-facts dt {
  color: var(--quiet);
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
}

.workflow-runtime-template-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--text);
  font-size: 0.84rem;
}

.workflow-note-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.workflow-note-links > span {
  width: 100%;
  color: var(--quiet);
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
}

.workflow-note-link {
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--text);
  background: rgba(255, 255, 255, 0.04);
  text-decoration: none;
  cursor: pointer;
}

.workflow-note-link:hover,
.workflow-note-link:focus-visible {
  border-color: rgba(61, 220, 151, 0.42);
  outline: none;
}

.workflow-agent-settings-tabs {
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  padding: 0 0 10px;
  border-bottom: 1px solid var(--line);
}

.workflow-agent-settings-tabs button {
  min-width: 0;
  height: 34px;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 7px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.28);
  font-size: 0.76rem;
  font-weight: 800;
  white-space: nowrap;
  cursor: pointer;
}

.workflow-agent-settings-tabs button:hover,
.workflow-agent-settings-tabs button.active {
  color: var(--ink);
  border-color: var(--line-strong);
  background: var(--panel-2);
}

.workflow-agent-settings-tabs button.active {
  color: var(--accent);
  border-color: rgba(61, 220, 151, 0.36);
}

.workflow-agent-settings-tabs + .workflow-agent-settings {
  padding-top: 0;
  border-top: 0;
}

.workflow-agent-tool-subheader + .workflow-agent-settings {
  border-top: 0;
}

.workflow-agent-tool-menu-popover {
  position: absolute;
  top: 34px;
  left: 0;
  right: 0;
  z-index: 55;
  display: none;
  max-height: 210px;
  overflow: auto;
  padding: 8px 9px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: #11161f;
  box-shadow: 0 16px 42px rgba(0, 0, 0, 0.42);
}

.workflow-agent-tool-menu-popover::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: -8px;
  height: 8px;
}

.workflow-agent-settings-tabs.tools-open .workflow-agent-tool-menu-popover,
.workflow-agent-tools-trigger:hover ~ .workflow-agent-tool-menu-popover,
.workflow-agent-tools-trigger:focus ~ .workflow-agent-tool-menu-popover,
.workflow-agent-tool-menu-popover:hover,
.workflow-agent-tool-menu-popover:focus-within {
  display: block;
}

.workflow-agent-tool-menu-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 7px;
}

.workflow-agent-tool-menu-list button {
  min-width: 0;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 9px;
  align-items: center;
  min-height: 38px;
  padding: 5px 7px;
  border: 0;
  border-radius: 7px;
  color: var(--ink);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.workflow-agent-tool-menu-list button:hover,
.workflow-agent-tool-menu-list button:focus-visible {
  background: var(--panel-2);
  outline: none;
}

.workflow-agent-tool-menu-list span {
  width: 28px;
  height: 28px;
  display: inline-grid;
  place-items: center;
  border-radius: 7px;
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
}

.workflow-agent-tool-subheader > span {
  width: 34px;
  height: 34px;
  display: inline-grid;
  place-items: center;
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
}

.workflow-agent-tool-menu-list b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9rem;
}

.workflow-agent-tool-subheader {
  min-width: 0;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.workflow-node-settings-sheet .workflow-agent-tool-subheader {
  grid-template-columns: 34px minmax(0, 1fr) auto;
  column-gap: 12px;
  justify-items: start;
  text-align: left;
}

.workflow-node-settings-sheet .workflow-agent-tool-subheader .workflow-agent-tool-change-button {
  justify-self: end;
  align-self: center;
  width: auto;
  min-height: 0;
  height: 26px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 8px;
  font-size: 0.72rem;
  font-weight: 750;
  line-height: 1;
  white-space: nowrap;
}

.workflow-node-settings-sheet .workflow-agent-tool-subheader .workflow-agent-tool-change-button i {
  font-size: 0.72rem;
}

.workflow-agent-output-subheader > div {
  min-height: 34px;
  display: flex;
  align-items: center;
}

.workflow-agent-tool-subheader h4,
.workflow-agent-tool-subheader p {
  margin: 0;
  min-width: 0;
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-agent-tool-subheader p {
  color: var(--muted);
  font-size: 0.76rem;
}

.workflow-schedule-settings {
  gap: 12px;
}

.workflow-schedule-settings label {
  display: grid;
  gap: 6px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.workflow-schedule-settings label > span {
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 700;
}

.workflow-schedule-settings select,
.workflow-schedule-settings input[type="datetime-local"] {
  width: 100%;
  min-height: 36px;
}

.workflow-schedule-settings small {
  color: var(--quiet);
  line-height: 1.35;
}

.workflow-remove-button {
  height: 36px;
  border: 1px solid rgba(255, 107, 107, 0.42);
  border-radius: var(--radius);
  color: var(--danger);
  background: rgba(255, 107, 107, 0.08);
  cursor: pointer;
}

.workflow-test-button {
  height: 36px;
  padding: 0 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--panel-2);
  cursor: pointer;
}

.workflow-test-button.is-running {
  border-color: rgba(247, 200, 106, 0.42);
  color: var(--warn);
  background: rgba(247, 200, 106, 0.08);
}

.workflow-spin {
  animation: workflow-spin 0.9s linear infinite;
}

@keyframes workflow-spin {
  to {
    transform: rotate(360deg);
  }
}

.workflow-test-button:hover {
  border-color: var(--accent);
}

.workflow-test-button:disabled {
  cursor: wait;
  opacity: 0.65;
}

.workflow-test-result-button.passed {
  color: var(--accent);
}

.workflow-test-result-button.failed {
  color: var(--danger);
}

.workflow-test-result-button.running {
  color: var(--warn);
}

.workflow-test-dialog-backdrop {
  position: fixed;
  z-index: 80;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 76px 22px 22px;
  pointer-events: none;
}

.workflow-test-dialog {
  position: relative;
  width: min(920px, calc(100vw - 44px));
  max-height: min(760px, calc(100vh - 98px));
  display: grid;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--panel);
  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.48);
  pointer-events: auto;
}

.workflow-test-dialog .workflow-test-watch {
  max-height: min(720px, calc(100vh - 112px));
  overflow: auto;
  margin: 0;
  border: 0;
  border-radius: 0;
}

.workflow-test-dialog .workflow-test-watch > header {
  padding-right: 46px;
}

.workflow-test-dialog-close {
  position: absolute;
  z-index: 2;
  top: 12px;
  right: 12px;
  width: 34px;
  height: 34px;
  display: inline-grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.72);
  cursor: pointer;
}

.workflow-test-dialog-close:hover,
.workflow-test-dialog-close:focus-visible {
  color: var(--ink);
  border-color: var(--accent);
}

.workflow-test-watch {
  display: grid;
  gap: 12px;
  margin-top: 14px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
}

.workflow-test-watch.stale {
  border-style: dashed;
  opacity: 0.86;
}

.workflow-test-watch.running {
  border-color: rgba(247, 200, 106, 0.42);
  background: linear-gradient(180deg, rgba(247, 200, 106, 0.06), var(--panel) 42%);
}

.workflow-test-watch.passed {
  border-color: rgba(61, 220, 151, 0.38);
}

.workflow-test-watch.failed {
  border-color: rgba(255, 107, 107, 0.48);
}

.workflow-test-progress {
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
}

.workflow-test-progress span {
  display: block;
  width: 38%;
  height: 100%;
  border-radius: inherit;
  background: var(--warn);
  animation: workflow-progress-slide 1.15s ease-in-out infinite;
}

@keyframes workflow-progress-slide {
  0% {
    transform: translateX(-110%);
  }
  100% {
    transform: translateX(280%);
  }
}

.workflow-node.needs-setup {
  border-color: rgba(255, 195, 87, 0.6);
}

.workflow-node.stale {
  border-color: rgba(139, 151, 169, 0.72);
}

.workflow-node.failed {
  border-color: rgba(255, 107, 107, 0.7);
}

.workflow-node.passed,
.workflow-node.configured {
  border-color: rgba(61, 220, 151, 0.52);
}

.workflow-node-handle {
  position: absolute;
  width: 12px;
  height: 12px;
  padding: 0;
  border: 2px solid var(--line-strong);
  border-radius: 50%;
  background: var(--panel);
  cursor: crosshair;
  z-index: 5;
}

.workflow-node-handle.connected-target {
  z-index: 5;
}

.workflow-node-handle.connected-source {
  z-index: 6;
}

.workflow-node-handle.input {
  left: -7px;
  top: 50%;
  transform: translateY(-50%);
}

.workflow-node-handle.output {
  right: -7px;
  top: 50%;
  transform: translateY(-50%);
}

.workflow-node-handle.left {
  left: -7px;
  right: auto;
  top: 50%;
  bottom: auto;
  transform: translateY(-50%);
}

.workflow-node-handle.right {
  left: auto;
  right: -7px;
  top: 50%;
  bottom: auto;
  transform: translateY(-50%);
}

.workflow-node-handle.top {
  left: 50%;
  right: auto;
  top: -7px;
  bottom: auto;
  transform: translateX(-50%);
}

.workflow-node-handle.bottom {
  left: 50%;
  right: auto;
  top: auto;
  bottom: -7px;
  transform: translateX(-50%);
}

.workflow-node.trigger .workflow-node-handle.right {
  right: -20px;
  top: 48px;
}

.workflow-node.trigger .workflow-node-handle.top {
  left: 76px;
  top: -7px;
  transform: translateX(-50%);
}

.workflow-node.trigger .workflow-node-handle.bottom {
  left: 76px;
  top: 89px;
  bottom: auto;
  transform: translateX(-50%);
}

.workflow-node.logic-gate .workflow-node-handle.left {
  left: 19px;
  top: 58px;
  transform: translateY(-50%);
}

.workflow-node.logic-gate .workflow-node-handle.right {
  right: 19px;
  top: 58px;
  transform: translateY(-50%);
}

.workflow-node.logic-gate .workflow-node-handle.top {
  left: 84px;
  top: -7px;
  transform: translateX(-50%);
}

.workflow-node.logic-gate .workflow-node-handle.bottom {
  left: 84px;
  top: 109px;
  bottom: auto;
  transform: translateX(-50%);
}

.workflow-node.delay .workflow-node-handle.left {
  left: 9px;
  top: 48px;
  transform: translateY(-50%);
}

.workflow-node.delay .workflow-node-handle.right {
  right: 9px;
  top: 48px;
  transform: translateY(-50%);
}

.workflow-node.delay .workflow-node-handle.top {
  left: 94px;
  top: -7px;
  transform: translateX(-50%);
}

.workflow-node.delay .workflow-node-handle.bottom {
  left: 94px;
  top: 89px;
  bottom: auto;
  transform: translateX(-50%);
}

.workflow-node.trigger .workflow-node-handle.output:hover,
.workflow-node.trigger.connecting .workflow-node-handle.output {
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: 0 0 0 4px rgba(61, 220, 151, 0.16);
}

.workflow-node-handle:hover,
.workflow-node.connecting .workflow-node-handle.output,
.workflow-node-handle.drag-target {
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: 0 0 0 5px rgba(61, 220, 151, 0.12);
}

.workflow-node-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  align-items: center;
}

.workflow-node-badges span,
.workflow-node-badges em,
.workflow-node-badges button {
  min-width: 0;
  max-width: 100%;
  padding: 2px 6px;
  border-radius: 999px;
  font-size: 0.66rem;
  font-style: normal;
  line-height: 1.25;
}

.workflow-node-badges span {
  color: var(--ink);
  background: var(--panel-2);
}

.workflow-node-badges span.configured,
.workflow-node-badges span.passed {
  color: #07140f;
  background: var(--accent);
}

.workflow-node-badges span.needs-setup,
.workflow-node-badges span.running {
  color: #181006;
  background: var(--warn);
}

.workflow-node.running {
  animation: workflow-node-pulse 1.4s ease-in-out infinite;
}

.workflow-node-badges span.stale {
  color: var(--ink);
  background: rgba(139, 151, 169, 0.32);
}

.workflow-node-badges span.failed {
  color: #220709;
  background: var(--danger);
}

.workflow-node-badges em {
  overflow: hidden;
  color: var(--quiet);
  text-overflow: ellipsis;
  white-space: nowrap;
  background: rgba(255, 255, 255, 0.04);
}

.workflow-node-badges button {
  overflow: hidden;
  border: 1px solid rgba(139, 151, 169, 0.12);
  color: var(--quiet);
  text-overflow: ellipsis;
  white-space: nowrap;
  background: rgba(255, 255, 255, 0.05);
  cursor: pointer;
}

.workflow-node-badges button:hover,
.workflow-node-badges button:focus-visible {
  border-color: rgba(61, 220, 151, 0.42);
  color: var(--ink);
  background: rgba(61, 220, 151, 0.13);
}

.workflow-test-watch header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 12px;
}

.workflow-test-watch-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.workflow-test-tabs {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.32);
}

.workflow-test-tabs button {
  min-width: 54px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  color: var(--quiet);
  background: transparent;
  cursor: pointer;
}

.workflow-test-tabs button[aria-selected="true"] {
  color: #07140f;
  background: var(--accent);
}

.workflow-test-watch h4 {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
}

.workflow-test-watch.running h4 {
  color: var(--warn);
}

.workflow-test-watch.failed h4 {
  color: var(--danger);
}

.workflow-test-watch.passed h4 {
  color: var(--accent);
}

.workflow-test-watch p,
.workflow-test-watch small {
  color: var(--quiet);
}

.workflow-test-node-list {
  display: grid;
  gap: 6px;
}

.workflow-test-node {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: start;
  width: 100%;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.28);
  text-align: left;
  cursor: pointer;
}

.workflow-test-node.active,
.workflow-test-node:hover {
  border-color: var(--accent);
  background: rgba(61, 220, 151, 0.06);
}

.workflow-test-node:focus-visible {
  outline: 2px solid rgba(61, 220, 151, 0.72);
  outline-offset: 2px;
}

.workflow-test-node > span {
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
  color: var(--quiet);
}

.workflow-test-node.passed > span {
  color: var(--accent);
}

.workflow-test-node.failed > span {
  color: var(--danger);
}

.workflow-test-node.running > span {
  color: var(--warn);
}

.workflow-test-node.skipped > span {
  color: var(--muted);
}

.workflow-test-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.workflow-test-meta span {
  min-height: 26px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 9px;
  border-radius: 999px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.05);
  font-size: 0.76rem;
}

.workflow-test-meta span.passed {
  color: var(--accent);
  background: rgba(61, 220, 151, 0.09);
}

.workflow-test-meta span.failed {
  color: var(--danger);
  background: rgba(255, 107, 107, 0.09);
}

.workflow-test-meta span.running {
  color: var(--warn);
  background: rgba(247, 200, 106, 0.09);
}

.workflow-project-context-meta {
  display: grid;
  gap: 10px;
  align-items: center;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.035);
}

.workflow-project-context-meta > div {
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.workflow-project-context-meta > div:first-child {
  display: grid;
  gap: 2px;
}

.workflow-project-context-meta strong {
  color: var(--ink);
  font-size: 0.8rem;
}

.workflow-project-context-meta small {
  overflow: hidden;
  color: var(--quiet);
  font-size: 0.72rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-project-context-meta span {
  min-height: 24px;
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  border-radius: 999px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
  font-size: 0.72rem;
  font-weight: 750;
}

.workflow-project-context-meta span.pinned {
  color: var(--accent);
  background: rgba(61, 220, 151, 0.09);
}

.workflow-project-context-meta span.retrieval {
  color: #93c5fd;
  background: rgba(96, 165, 250, 0.1);
}

.workflow-project-context-meta span.manual {
  color: var(--warn);
  background: rgba(247, 200, 106, 0.09);
}

.workflow-test-node-detail {
  display: grid;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.28);
}

.workflow-test-node-detail header {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.workflow-test-node-detail h4 {
  min-width: 0;
  overflow-wrap: anywhere;
}

.workflow-test-node-detail p {
  margin: 0;
  color: var(--danger);
}

.workflow-test-node-detail h5 {
  margin: 0 0 6px;
  color: var(--quiet);
  font-size: 0.72rem;
}

.workflow-test-node-detail > div {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.workflow-test-node-detail pre {
  max-height: 180px;
  overflow: auto;
  margin: 0;
  padding: 8px;
  border-radius: 7px;
  color: var(--muted);
  background: rgba(9, 10, 12, 0.52);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@keyframes workflow-node-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(255, 195, 87, 0.18), 0 14px 32px rgba(0, 0, 0, 0.22);
  }
  70% {
    box-shadow: 0 0 0 8px rgba(255, 195, 87, 0), 0 14px 32px rgba(0, 0, 0, 0.22);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(255, 195, 87, 0), 0 14px 32px rgba(0, 0, 0, 0.22);
  }
}

@keyframes workflow-helper-land {
  0% {
    opacity: 1;
    transform: translate(0, 0) scale(1);
  }
  72% {
    opacity: 0.86;
    transform: translate(var(--workflow-helper-land-x, 280px), var(--workflow-helper-land-y, 0)) scale(0.18);
  }
  100% {
    opacity: 0;
    transform: translate(var(--workflow-helper-land-x, 280px), var(--workflow-helper-land-y, 0)) scale(0.04);
  }
}

@keyframes workflow-toolbar-land-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(61, 220, 151, 0.6);
  }
  55% {
    box-shadow: 0 0 0 8px rgba(61, 220, 151, 0.16);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(61, 220, 151, 0);
  }
}

.workflow-test-node b,
.workflow-test-node small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-test-node strong {
  color: var(--quiet);
  font-size: 0.72rem;
  text-transform: uppercase;
}

.workflow-test-node p {
  grid-column: 2 / -1;
  margin: 0;
  color: var(--danger);
}

.workflow-test-tail {
  max-height: 180px;
  overflow: auto;
  margin: 0;
  padding: 10px;
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.54);
  font-size: 0.74rem;
  white-space: pre-wrap;
}

.workflow-test-tail.expanded {
  max-height: 420px;
}

.workflow-node-settings-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.workflow-node-settings-actions .workflow-remove-button {
  flex: 1 1 150px;
}

.workflow-node-settings-actions .workflow-test-button {
  flex: 1 1 130px;
}

.workflow-coordinator-intake-form,
.workflow-trusted-access-control {
  display: grid;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.2);
}

.workflow-coordinator-intake-form h4 {
  margin: 0;
}

.workflow-info-button {
  width: 17px;
  height: 17px;
  display: inline-grid;
  place-items: center;
  margin-left: 5px;
  padding: 0;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  color: var(--muted);
  background: rgba(9, 10, 12, 0.36);
  font-size: 0.58rem;
  vertical-align: text-bottom;
  cursor: pointer;
}

.workflow-info-button:hover {
  color: var(--accent);
  border-color: rgba(61, 220, 151, 0.42);
  background: rgba(61, 220, 151, 0.1);
}

.workflow-trusted-access-preview {
  display: grid;
  gap: 6px;
}

.workflow-trusted-access-preview p {
  margin: 0;
}

.workflow-trusted-access-preview span {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) auto minmax(0, 1.2fr);
  gap: 7px;
  align-items: center;
  padding: 7px 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.28);
  font-size: 0.8rem;
}

.workflow-trusted-access-preview b,
.workflow-trusted-access-preview em {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-style: normal;
}

.workflow-trusted-access-preview i {
  color: var(--muted);
  font-size: 0.68rem;
}

.workflow-help-overlay {
  position: fixed;
  z-index: 120;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgba(0, 0, 0, 0.48);
}

.workflow-help-overlay[hidden] {
  display: none;
}

.workflow-help-dialog,
.workflow-trusted-access-dialog {
  position: relative;
  width: min(520px, calc(100vw - 36px));
  max-height: calc(100vh - 48px);
  overflow: auto;
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: rgba(20, 24, 32, 0.98);
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.48);
}

.workflow-help-dialog .panel-icon {
  position: absolute;
  top: 10px;
  right: 10px;
}

.workflow-help-dialog h4,
.workflow-help-dialog p {
  margin: 0;
}

.workflow-help-dialog p {
  color: var(--muted);
  line-height: 1.45;
}

.workflow-trusted-access-dialog {
  width: min(760px, calc(100vw - 36px));
  overflow: visible;
}

.workflow-trusted-access-dialog header,
.workflow-trusted-access-dialog footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: start;
}

.workflow-trusted-access-dialog footer {
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
}

.workflow-trusted-access-dialog h4,
.workflow-trusted-access-dialog p {
  margin: 0;
}

.workflow-trusted-access-dialog p {
  color: var(--muted);
}

.workflow-trusted-access-editor {
  display: grid;
  gap: 8px;
  min-width: 0;
  position: relative;
  z-index: 2;
}

.workflow-trusted-access-rows {
  display: grid;
  gap: 8px;
}

.workflow-trusted-access-toolbar {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  margin-left: 2px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: rgba(9, 10, 12, 0.36);
}

.workflow-trusted-access-toolbar button {
  width: 28px;
  height: 24px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-right: 1px solid var(--line);
  color: var(--ink);
  background: transparent;
  font-size: 1rem;
  font-weight: 800;
  line-height: 1;
  cursor: pointer;
}

.workflow-trusted-access-toolbar button:last-child {
  border-right: 0;
}

.workflow-trusted-access-toolbar button:hover {
  background: rgba(61, 220, 151, 0.12);
  color: var(--accent);
}

.workflow-trusted-access-row {
  display: grid;
  grid-template-columns: 22px minmax(170px, 0.85fr) minmax(260px, 1.15fr);
  gap: 10px;
  align-items: end;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.26);
  cursor: default;
}

.workflow-trusted-access-row.selected {
  border-color: rgba(61, 220, 151, 0.6);
  background: rgba(61, 220, 151, 0.1);
  box-shadow: inset 0 0 0 1px rgba(61, 220, 151, 0.22);
}

.workflow-trusted-access-row-select {
  width: 18px;
  height: 18px;
  align-self: center;
  display: grid;
  place-items: center;
  padding: 0;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  color: transparent;
  background: rgba(9, 10, 12, 0.42);
  cursor: pointer;
}

.workflow-trusted-access-row-select:hover {
  border-color: rgba(61, 220, 151, 0.5);
}

.workflow-trusted-access-row.selected .workflow-trusted-access-row-select {
  border-color: rgba(61, 220, 151, 0.82);
  color: var(--accent-ink);
  background: var(--accent);
}

.workflow-trusted-access-row-select i {
  font-size: 0.62rem;
}

.workflow-trusted-access-row label {
  min-width: 0;
}

.workflow-trusted-access-row [data-workflow-trusted-access-email] {
  width: 100%;
  min-width: 0;
  height: 38px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45) !important;
  background-color: rgba(9, 10, 12, 0.45) !important;
  outline: none;
  appearance: none;
  -webkit-appearance: none;
  color-scheme: dark;
}

.workflow-trusted-access-row [data-workflow-trusted-access-email]:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px rgba(61, 220, 151, 0.16);
}

.workflow-trusted-access-row [data-workflow-trusted-access-email]::-webkit-contacts-auto-fill-button,
.workflow-trusted-access-row [data-workflow-trusted-access-email]::-webkit-credentials-auto-fill-button {
  visibility: hidden;
  pointer-events: none;
}

.workflow-email-parser-fields-control {
  display: grid;
  gap: 8px;
}

.workflow-email-parser-main-fields {
  display: grid;
  gap: 10px;
}

.workflow-email-parser-fields-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--muted);
  font-size: 0.78rem;
}

.workflow-email-parser-field-toolbar {
  display: inline-flex;
  align-items: center;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: rgba(9, 10, 12, 0.36);
}

.workflow-email-parser-field-toolbar button {
  width: 28px;
  height: 24px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-right: 1px solid var(--line);
  color: var(--ink);
  background: transparent;
  font-size: 1rem;
  font-weight: 800;
  line-height: 1;
  cursor: pointer;
}

.workflow-email-parser-field-toolbar button:last-child {
  border-right: 0;
}

.workflow-email-parser-field-toolbar button:hover {
  color: var(--accent);
  background: rgba(61, 220, 151, 0.12);
}

.workflow-email-parser-field-rows {
  display: grid;
  gap: 8px;
}

.workflow-email-parser-field-row {
  display: grid;
  grid-template-columns: 22px minmax(120px, 0.75fr) minmax(180px, 1.25fr);
  gap: 10px;
  align-items: end;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.workflow-email-parser-field-row.selected {
  border-color: rgba(61, 220, 151, 0.6);
  background: rgba(61, 220, 151, 0.1);
  box-shadow: inset 0 0 0 1px rgba(61, 220, 151, 0.22);
}

.workflow-email-parser-field-select {
  width: 18px;
  height: 18px;
  align-self: center;
  display: grid;
  place-items: center;
  padding: 0;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  color: transparent;
  background: rgba(9, 10, 12, 0.42);
  cursor: pointer;
}

.workflow-email-parser-field-row.selected .workflow-email-parser-field-select {
  border-color: rgba(61, 220, 151, 0.82);
  color: var(--accent-ink);
  background: var(--accent);
}

.workflow-email-parser-field-select i {
  font-size: 0.62rem;
}

.workflow-email-parser-output-preview textarea {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.76rem;
  line-height: 1.45;
}

@media (max-width: 760px) {
  .workflow-email-parser-field-row {
    grid-template-columns: 1fr;
  }
}

.workflow-schedule-window-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.workflow-schedule-days-checklist summary {
  min-height: 36px;
}

.workflow-trusted-project-checklist summary {
  min-height: 38px;
  font-size: 0.86rem;
}

.workflow-trusted-project-checklist div {
  z-index: 140;
  max-height: min(260px, 42vh);
  box-shadow: 0 20px 54px rgba(0, 0, 0, 0.55);
}

.workflow-trusted-project-checklist label {
  font-size: 0.84rem;
}

.workflow-trusted-access-save-button {
  border: 0;
}

.workflow-settings-note {
  display: grid;
  gap: 4px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.22);
}

.workflow-settings-note strong {
  color: var(--ink);
  font-size: 0.8rem;
}

.workflow-settings-note small {
  color: var(--quiet);
  line-height: 1.35;
}

.workflow-mapping-warning {
  border-color: rgba(245, 158, 11, 0.42);
  background: rgba(245, 158, 11, 0.08);
}

.workflow-mapping-warning strong {
  color: #fbbf24;
}

.workflow-output-contract p {
  color: var(--ink);
}

.workflow-internals header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.workflow-internals header button {
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--ink);
  background: var(--panel-2);
  cursor: pointer;
}

.workflow-internals ol {
  display: grid;
  gap: 7px;
  margin: 0;
  padding-left: 18px;
  color: var(--muted);
}

.workflow-file-head {
  min-height: 58px;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}

.workflow-file-title {
  display: grid;
  gap: 2px;
}

.workflow-file-name-row {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
}

.workflow-file-name-row h3 {
  margin: 0;
  font-size: 1.35rem;
  letter-spacing: 0;
}

.workflow-file-name-row .settings-save-status {
  flex: 0 0 auto;
}

.workflow-file-subtitle {
  color: var(--muted);
  font-size: 0.78rem;
}

.workflow-file-subtitle.editor {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 8px;
}

.workflow-unsaved-chip {
  display: inline-flex;
  align-items: center;
  min-height: 18px;
  padding: 0 7px;
  border: 1px solid rgba(255, 185, 72, 0.6);
  border-radius: 999px;
  color: #ffcf6a;
  background: rgba(255, 171, 45, 0.16);
  font-size: 0.68rem;
  font-weight: 850;
  line-height: 1;
  letter-spacing: 0;
  white-space: nowrap;
}

.workflow-builder {
  position: relative;
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  min-height: 0;
  height: 100%;
}

.workflow-canvas-panel {
  grid-template-rows: minmax(0, 1fr) auto;
  border: 0;
  background: transparent;
}

.workflow-screen .workflow-canvas {
  min-height: 0;
  height: 100%;
}

.workflow-canvas-panel > header {
  padding: 10px 0 14px;
}

.workflow-canvas-panel > .workflow-editor-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 16px;
  align-items: start;
}

.workflow-editor-title {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.workflow-name-button {
  justify-self: start;
  max-width: min(720px, 100%);
  min-height: 38px;
  padding: 3px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius);
  color: var(--ink);
  background: transparent;
  text-align: left;
  cursor: text;
}

.workflow-name-button:hover,
.workflow-name-button:focus-visible {
  border-color: var(--line-strong);
  background: rgba(9, 10, 12, 0.32);
  outline: none;
}

.workflow-name-button span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9rem;
  font-weight: 800;
}

.workflow-file-name-row .workflow-name-button span {
  font-size: 1.35rem;
}

.workflow-name-input {
  width: min(720px, 100%);
  height: 38px;
  padding: 0 8px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45);
  font-weight: 800;
  outline: none;
}

.workflow-editor-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 10px;
}

.workflow-tool-button.icon {
  width: 34px;
  padding: 0;
  display: inline-grid;
  place-items: center;
}

.workflow-toolbar {
  position: absolute;
  z-index: 12;
  top: 0;
  right: 0;
  bottom: 0;
  width: 58px;
  display: grid;
  grid-template-columns: 58px;
  min-height: 0;
  pointer-events: none;
}

.workflow-toolbar.open {
  width: calc(var(--workflow-toolbar-panel-width, 360px) + 58px);
  grid-template-columns: 58px var(--workflow-toolbar-panel-width, 360px);
}

.workflow-builder.workflow-toolbar-pinned .workflow-toolbar {
  position: relative;
  top: auto;
  right: auto;
  bottom: auto;
  grid-column: 2;
  grid-row: 1;
  align-self: stretch;
  height: auto;
  min-height: 0;
}

.workflow-toolbar-tray,
.workflow-toolbar-panel {
  pointer-events: auto;
}

.workflow-toolbar-tray {
  display: grid;
  grid-template-rows: 58px minmax(0, 1fr);
  align-items: stretch;
  padding: 0;
  border: 1px solid var(--line);
  border-right: 0;
  border-radius: var(--radius) 0 0 var(--radius);
  background: rgba(13, 17, 24, 0.96);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.32);
  overflow: hidden;
}

.workflow-builder.workflow-toolbar-pinned .workflow-toolbar-tray {
  border-radius: var(--radius) 0 0 var(--radius);
  box-shadow: none;
}

.workflow-toolbar-toggle-slot {
  display: grid;
  place-items: center;
  border-bottom: 1px solid var(--line);
}

.workflow-toolbar-tool-stack {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 14px 8px;
}

.workflow-toolbar-button,
.workflow-toolbar-panel-actions button {
  width: 38px;
  height: 38px;
  display: inline-grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.42);
  cursor: pointer;
}

.workflow-toolbar-button:hover,
.workflow-toolbar-button.active,
.workflow-toolbar-panel-actions button:hover {
  color: var(--ink);
  border-color: var(--line-strong);
  background: var(--panel-2);
}

.workflow-toolbar-button.active {
  color: var(--accent);
  border-color: rgba(61, 220, 151, 0.36);
}

.workflow-toolbar-button.workflow-toolbar-button-landing {
  animation: workflow-toolbar-land-pulse 720ms ease-out;
  color: var(--accent);
  border-color: rgba(61, 220, 151, 0.78);
}

.workflow-toolbar-button:disabled {
  cursor: not-allowed;
  opacity: 0.44;
}

.workflow-toolbar-panel {
  position: relative;
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  border: 1px solid var(--line);
  border-radius: 0 var(--radius) var(--radius) 0;
  background: rgba(20, 24, 32, 0.98);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.42);
  overflow: hidden;
}

.workflow-builder.workflow-toolbar-pinned .workflow-toolbar-panel {
  box-shadow: none;
}

.workflow-toolbar-panel-head {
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

.workflow-toolbar-panel-head > div:first-child {
  min-width: 0;
}

.workflow-toolbar-panel-head h4 {
  margin: 0;
  color: var(--ink);
  font-size: 1rem;
  line-height: 1.15;
  letter-spacing: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.workflow-toolbar-panel-actions {
  display: flex;
  gap: 8px;
}

.workflow-toolbar-panel-actions button[aria-pressed="true"] {
  color: var(--accent);
  border-color: rgba(61, 220, 151, 0.36);
}

.workflow-toolbar-panel-body {
  min-height: 0;
  overflow: auto;
  padding: 12px;
}

.workflow-toolbar-resize-handle {
  position: absolute;
  z-index: 2;
  top: 0;
  bottom: 0;
  left: -1px;
  width: 5px;
  cursor: col-resize;
  background: transparent;
}

.workflow-toolbar-resize-handle:hover {
  background: rgba(61, 220, 151, 0.44);
}

.workflow-ops-panel {
  display: grid;
  gap: 12px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: transparent;
}

.workflow-ops-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 10px 0;
  border-bottom: 1px solid var(--line);
}

.workflow-ops-tabs button {
  min-width: 0;
  height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-bottom: 0;
  border-radius: 7px 7px 0 0;
  color: var(--muted);
  background: transparent;
  font-size: 0.76rem;
  font-weight: 850;
  cursor: pointer;
}

.workflow-ops-tabs button span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-ops-tabs button:hover,
.workflow-ops-tabs button.active,
.workflow-ops-tabs button[aria-selected="true"] {
  color: var(--ink);
  border-color: var(--line);
  background: rgba(9, 10, 12, 0.28);
}

.workflow-ops-tabs button.active {
  color: var(--accent);
  max-width: 100%;
}

.workflow-ops-panel > header {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 12px 12px 0;
}

.workflow-ops-panel h4,
.workflow-ops-panel h5,
.workflow-ops-panel p {
  margin: 0;
}

.workflow-ops-panel p,
.workflow-run-log-row small,
.workflow-run-log-row p {
  color: var(--muted);
}

.workflow-active-toggle {
  height: 36px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  background: #0d1118;
  font-weight: 850;
  cursor: pointer;
}

.workflow-active-toggle.active {
  border-color: rgba(61, 220, 151, 0.38);
  color: var(--accent);
  background: rgba(61, 220, 151, 0.1);
}

.workflow-active-toggle:hover {
  border-color: var(--line-strong);
  color: var(--ink);
}

.workflow-ops-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 0 12px;
}

.workflow-ops-metrics span {
  display: grid;
  gap: 4px;
  min-width: 0;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.25);
}

.workflow-ops-metrics span.danger {
  border-color: rgba(255, 92, 122, 0.38);
  background: rgba(255, 92, 122, 0.08);
}

.workflow-ops-metrics small {
  color: var(--quiet);
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
}

.workflow-ops-metrics b {
  overflow: hidden;
  color: var(--ink);
  font-size: 0.82rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-run-log {
  display: grid;
  gap: 8px;
  padding: 0 12px 12px;
}

.workflow-operations-run-detail {
  min-height: 0;
  display: grid;
  gap: 10px;
  padding: 0 12px 12px;
}

.workflow-operations-run-detail .workflow-run-output pre {
  max-height: 240px;
}

.workflow-run-log-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
}

.workflow-run-again-button {
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid rgba(59, 130, 246, 0.52);
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.3);
  color: #7dd3fc;
  cursor: pointer;
  line-height: 1;
  position: relative;
}

.workflow-run-again-button i {
  display: block;
  width: 14px;
  height: 14px;
  font-size: 14px;
  line-height: 14px;
  text-align: center;
}

.workflow-run-again-button:hover,
.workflow-run-again-button:focus-visible {
  border-color: rgba(125, 211, 252, 0.86);
  color: #bae6fd;
  outline: none;
}

.workflow-run-again-button[data-workflow-tooltip]::after,
.workflow-run-again-button[data-workflow-tooltip]::before {
  position: absolute;
  left: 50%;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.workflow-run-again-button[data-workflow-tooltip]::after {
  content: attr(data-workflow-tooltip);
  z-index: 10000;
  bottom: calc(100% + 9px);
  padding: 6px 8px;
  border: 1px solid var(--line-strong);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(9, 10, 12, 0.96);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.32);
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  transform: translate(-50%, 4px);
}

.workflow-run-again-button[data-workflow-tooltip]::before {
  content: "";
  z-index: 10001;
  bottom: calc(100% + 4px);
  border: 5px solid transparent;
  border-top-color: var(--line-strong);
  transform: translate(-50%, 4px);
}

.workflow-run-again-button[data-workflow-tooltip]:hover::after,
.workflow-run-again-button[data-workflow-tooltip]:hover::before,
.workflow-run-again-button[data-workflow-tooltip]:focus-visible::after,
.workflow-run-again-button[data-workflow-tooltip]:focus-visible::before {
  opacity: 1;
  transform: translate(-50%, 0);
}

.workflow-run-log-row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: start;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
  cursor: pointer;
}

.workflow-run-log-row:hover,
.workflow-run-log-row:focus-visible {
  border-color: var(--line-strong);
  background: var(--panel-2);
  outline: none;
}

.workflow-run-log-row > span {
  color: var(--accent);
}

.workflow-run-log-row.failed > span,
.workflow-run-log-row.failed em {
  color: var(--danger);
}

.workflow-run-log-row.running > span,
.workflow-run-log-row.running em {
  color: var(--warn);
}

.workflow-run-log-row b,
.workflow-run-log-row small,
.workflow-run-log-row p {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-run-log-row em {
  color: var(--quiet);
  font-size: 0.72rem;
  font-style: normal;
  font-weight: 800;
  text-transform: uppercase;
}

.workflow-run-overlay {
  position: fixed;
  z-index: 145;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
  background: transparent;
  pointer-events: none;
}

.workflow-run-overlay[hidden] {
  display: none;
}

.workflow-run-dialog {
  position: relative;
  width: min(760px, calc(100vw - 48px));
  max-height: min(760px, calc(100vh - 48px));
  display: grid;
  grid-template-rows: auto auto minmax(0, auto) minmax(0, 1fr) auto;
  gap: 12px;
  overflow: hidden;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(20, 24, 32, 0.98);
  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.48);
  pointer-events: auto;
}

.workflow-run-dialog-head,
.workflow-run-dialog-actions {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: flex-start;
}

.workflow-run-dialog-head {
  cursor: move;
  user-select: none;
}

.workflow-run-dialog-head-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.workflow-run-dialog-head p,
.workflow-run-dialog-head h3,
.workflow-run-dialog-head span,
.workflow-run-dialog-summary p,
.workflow-run-recommendation h4,
.workflow-run-recommendation p,
.workflow-run-output h4,
.workflow-run-steps h4 {
  margin: 0;
}

.workflow-run-dialog-head p {
  color: var(--quiet);
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
}

.workflow-run-dialog-head h3 {
  font-size: 1.25rem;
}

.workflow-run-dialog-head span,
.workflow-run-dialog-summary p,
.workflow-run-step small,
.workflow-run-step p {
  color: var(--muted);
}

.workflow-run-dialog-summary small {
  display: block;
  margin-top: 2px;
  color: var(--quiet);
  font-size: 0.72rem;
  font-weight: 750;
}

.workflow-run-dialog-summary,
.workflow-run-recommendation,
.workflow-run-output,
.workflow-run-steps {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.workflow-run-dialog-summary {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 12px;
}

.workflow-run-dialog-summary > span {
  color: var(--accent);
}

.workflow-run-dialog-summary.failed > span {
  color: var(--danger);
}

.workflow-run-dialog-summary.running > span {
  color: var(--warn);
}

.workflow-run-recommendation,
.workflow-run-output,
.workflow-run-steps {
  display: grid;
  gap: 10px;
  padding: 12px;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
}

.workflow-repair-button {
  justify-self: start;
  height: 34px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid rgba(61, 220, 151, 0.36);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(61, 220, 151, 0.08);
  font-weight: 800;
  cursor: pointer;
}

.workflow-repair-button:hover {
  border-color: rgba(61, 220, 151, 0.58);
  background: rgba(61, 220, 151, 0.14);
}

.workflow-run-output pre {
  max-height: 180px;
  overflow: auto;
  scrollbar-gutter: stable;
  margin: 0;
  color: var(--ink);
  white-space: pre-wrap;
}

.workflow-run-artifact-list {
  display: grid;
  gap: 8px;
}

.workflow-run-artifact-row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  width: 100%;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.28);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}

.workflow-run-artifact-row:hover {
  border-color: rgba(61, 220, 151, 0.42);
}

.workflow-run-artifact-row span {
  color: var(--accent);
}

.workflow-run-artifact-row b {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-run-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.workflow-run-metrics span {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 7px 9px;
  border: 1px solid rgba(61, 220, 151, 0.22);
  border-radius: 7px;
  background: rgba(61, 220, 151, 0.08);
}

.workflow-run-metrics b {
  color: var(--accent);
}

.workflow-run-metrics small {
  color: var(--muted);
}

.workflow-run-step {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--line);
}

.workflow-run-step > div {
  min-width: 0;
}

.workflow-run-step header {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: baseline;
  min-width: 0;
}

.workflow-run-step:first-of-type {
  border-top: 0;
  padding-top: 0;
}

.workflow-run-step > span {
  color: var(--accent);
}

.workflow-run-step.failed > span {
  color: var(--danger);
}

.workflow-run-step.running > span {
  color: var(--warn);
}

.workflow-run-tool-calls {
  display: grid;
  gap: 6px;
  margin-top: 8px;
}

.workflow-run-tool-call {
  display: grid;
  grid-template-columns: minmax(112px, 132px) minmax(0, 1fr);
  gap: 10px;
  align-items: baseline;
  padding: 7px 8px;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 7px;
  background: rgba(9, 10, 12, 0.22);
}

.workflow-run-tool-call b {
  font-size: 0.78rem;
}

.workflow-run-tool-call small {
  min-width: 0;
}

.workflow-run-queued-runs {
  display: grid;
  gap: 8px;
}

.workflow-run-queued-run {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: start;
  width: 100%;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: rgba(9, 10, 12, 0.22);
}

.workflow-run-queued-run > span {
  color: var(--accent);
  padding-top: 2px;
}

.workflow-run-queued-run.failed > span {
  color: var(--danger);
}

.workflow-run-queued-run.running > span,
.workflow-run-queued-run.waiting_for_approval > span {
  color: var(--warn);
}

.workflow-run-queued-run b,
.workflow-run-queued-run small {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workflow-run-queued-run p,
.workflow-run-queued-run ul,
.workflow-run-queued-run em {
  display: block;
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.35;
}

.workflow-run-queued-run ul {
  padding-left: 16px;
}

.workflow-run-queued-run li + li {
  margin-top: 3px;
}

.workflow-run-queued-run .workflow-run-queued-fix {
  color: var(--text);
}

.workflow-run-approval-actions {
  display: grid;
  gap: 8px;
  margin-top: 10px;
}

.workflow-run-approval-history {
  display: grid;
  gap: 4px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.025);
}

.workflow-run-approval-history.rejected {
  border-color: rgba(255, 95, 95, 0.35);
}

.workflow-run-approval-history b,
.workflow-run-approval-history p {
  margin: 0;
}

.workflow-run-approval-history p {
  color: var(--muted);
  font-size: 0.82rem;
}

@media (max-width: 1120px) {.workflow-canvas-panel > .workflow-editor-head {
    grid-template-columns: 1fr;
  }

  .workflow-editor-actions {
    justify-content: flex-start;
  }

  .workflow-ops-panel > header {
    align-items: flex-start;
    flex-direction: column;
  }

  .workflow-ops-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.workflow-tool-button {
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.28);
  cursor: pointer;
}

.workflow-tool-button:hover {
  color: var(--ink);
  border-color: var(--line-strong);
}

.workflow-tool-button:disabled {
  cursor: not-allowed;
  opacity: 0.48;
}

.workflow-composer {
  width: min(920px, calc(100% - 28px));
  display: grid;
  gap: 8px;
  margin: 0 auto 18px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.workflow-composer textarea {
  width: 100%;
  min-height: 44px;
  max-height: 96px;
  resize: vertical;
  border: 0;
  color: var(--ink);
  background: transparent;
  outline: none;
  line-height: 1.35;
}

.workflow-assist-thread {
  display: grid;
  align-content: start;
  grid-auto-rows: max-content;
  gap: 18px;
  max-height: 240px;
  overflow: auto;
  scrollbar-gutter: stable;
}

.workflow-assist-message {
  display: grid;
  align-self: start;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
}

.workflow-assist-message.user {
  width: 90%;
  justify-self: end;
  margin-left: 10%;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(61, 220, 151, 0.08);
}

.workflow-assist-message.assistant {
  justify-self: stretch;
  color: var(--muted);
  line-height: 1.48;
}

.workflow-assist-turn-divider {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 10px;
  margin: 2px 0 10px;
}

.workflow-assist-turn-divider span {
  height: 1px;
  background: var(--line);
}

.workflow-assist-turn-divider small {
  color: var(--muted-2);
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;
}

.workflow-assist-message p {
  margin: 0;
  color: var(--ink);
}

.workflow-assist-message.user p {
  white-space: pre-wrap;
}

.workflow-assist-message-body {
  display: grid;
  color: var(--muted);
  line-height: 1.48;
}

.workflow-assist-message-body p,
.workflow-assist-message-body ul {
  margin: 0;
  color: inherit;
}

.workflow-assist-message-body p + p,
.workflow-assist-message-body p + ul,
.workflow-assist-message-body ul + p,
.workflow-assist-message-body ul + ul {
  margin-top: 12px;
}

.workflow-assist-message-body ul {
  padding-left: 18px;
}

.workflow-assist-message-body li + li {
  margin-top: 6px;
}

.workflow-assist-message-body strong {
  color: var(--ink-strong);
  font-weight: 750;
}

.workflow-assist-working {
  display: grid;
  gap: 10px;
  color: var(--muted);
}

.workflow-assist-working-head {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 8px;
  color: var(--ink);
  font-weight: 650;
}

.workflow-assist-working-head small {
  color: var(--muted-2);
  font-size: 11px;
  font-weight: 650;
}

.workflow-assist-working ol {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.workflow-assist-working li {
  display: grid;
  grid-template-columns: 14px 1fr;
  align-items: center;
  gap: 8px;
  color: var(--muted-2);
  font-size: 13px;
}

.workflow-assist-working li i {
  color: var(--accent);
  font-size: 10px;
}

.workflow-assist-working li.active {
  color: var(--ink);
}

.workflow-assist-actions {
  display: flex;
  justify-content: flex-start;
  gap: 8px;
}

.workflow-assist-actions button {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--ink);
  background: var(--panel-2);
  cursor: pointer;
}

.workflow-composer-bar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 10px;
}

.workflow-provider-select {
  width: 88px;
}

.workflow-model-select {
  width: 132px;
}

.workflow-node.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px rgba(61, 220, 151, 0.28), 0 18px 38px rgba(0, 0, 0, 0.28);
}

.workflow-node.trigger.active,
.workflow-node.action.active,
.workflow-node.agent.active,
.workflow-node.logic-gate.active,
.workflow-node.delay.active {
  border-color: var(--accent);
}

.workflow-node header .workflow-node-title-button {
  width: 100%;
  height: auto;
  min-height: 32px;
  min-width: 0;
  max-width: 100%;
  display: inline-flex;
  align-items: center;
  padding: 0;
  border: 0;
  line-height: 1.1;
  overflow: hidden;
  color: inherit;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: transparent;
  text-align: left;
}

.workflow-node header .workflow-node-title-button {
  color: var(--ink);
  font-weight: 750;
}

.workflow-node-settings-sheet {
  position: absolute;
  z-index: 6;
  top: 92px;
  right: 18px;
  width: min(360px, calc(100% - 36px));
  max-height: calc(100vh - 150px);
  overflow: auto;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.44);
}

.workflow-node-settings-sheet header {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
}

.workflow-node-settings-sheet header button {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.workflow-node-settings-sheet header button:hover {
  color: var(--ink);
  background: var(--panel-2);
}

.workflow-toolbar-panel .workflow-node-settings-sheet {
  position: static;
  z-index: auto;
  top: auto;
  right: auto;
  width: auto;
  max-height: none;
  overflow: visible;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.workflow-toolbar-panel .workflow-node-settings-sheet > .workflow-agent-settings:first-child,
.workflow-toolbar-panel .workflow-node-settings-sheet > .workflow-agent-tool-config:first-child {
  padding-top: 0;
  border-top: 0;
}

.workflow-toolbar-panel .workflow-composer {
  width: 100%;
  height: 100%;
  min-height: 0;
  grid-template-rows: minmax(0, 1fr) auto auto;
  gap: 8px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  overflow: hidden;
}

.workflow-toolbar-panel .workflow-composer-empty {
  grid-template-rows: minmax(0, 1fr) auto auto;
}

.workflow-toolbar-panel .workflow-composer-empty textarea {
  grid-row: 2;
}

.workflow-toolbar-panel .workflow-composer-empty .workflow-composer-bar {
  grid-row: 3;
}

.workflow-toolbar-panel .workflow-composer textarea {
  min-width: 0;
  min-height: 78px;
  max-height: min(240px, 34vh);
  height: 112px;
  resize: vertical;
  align-self: end;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.28);
}

.workflow-toolbar-panel .workflow-composer-bar {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(76px, 1fr) minmax(96px, 1.35fr) 34px 34px;
  gap: 8px;
  align-items: center;
}

.workflow-toolbar-panel .workflow-composer-bar .coordinator-provider-control,
.workflow-toolbar-panel .workflow-composer-bar .coordinator-model-control {
  min-width: 0;
  width: 100%;
}

.workflow-toolbar-panel .workflow-provider-select,
.workflow-toolbar-panel .workflow-model-select {
  width: 100%;
}

.workflow-toolbar-panel .workflow-assist-thread {
  min-height: 0;
  max-height: none;
  overflow: auto;
  padding-right: 2px;
}

.workflow-toolbar-panel .workflow-assist-message {
  width: 100%;
}

.workflow-toolbar-panel .workflow-assist-message.user {
  width: 90%;
}

.workflow-toolbar-panel .workflow-assist-actions {
  position: sticky;
  bottom: 0;
  padding: 8px 0 2px;
  background: var(--panel);
}

.workflow-empty-entry {
  position: absolute;
  left: 50%;
  width: 132px;
  height: 42px;
  margin-left: -66px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.42);
  cursor: pointer;
}

.workflow-empty-entry.trigger {
  top: 180px;
}

.workflow-empty-entry.action {
  top: 242px;
}

.workflow-advanced-settings summary {
  cursor: pointer;
  color: var(--muted);
  font-weight: 700;
}

.workflow-advanced-details,
.workflow-advanced-settings {
  padding: 0 12px 4px;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
}

.workflow-advanced-details[open],
.workflow-advanced-settings[open] {
  display: grid;
  gap: 22px;
}

.workflow-advanced-details summary,
.workflow-advanced-settings summary {
  margin: 0 0 4px -12px;
}

.workflow-advanced-details .settings-toggle-row,
.workflow-advanced-settings .settings-toggle-row {
  min-height: 0;
  padding: 2px 0 0;
  margin-bottom: 16px;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.workflow-advanced-details .workflow-trusted-access-control,
.workflow-advanced-settings .workflow-trusted-access-control {
  padding: 0;
  margin-bottom: 16px;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.workflow-advanced-details > label,
.workflow-advanced-settings > label {
  margin-top: 6px;
  margin-bottom: 4px;
}

.workflow-advanced-settings textarea {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
`;

export const SHELL_APPEARANCE_CSS = `
:root {
  --accent-rgb: 61, 220, 151;
  --appearance-wallpaper: none;
  --appearance-grid-corner: url("/assets/themes/green-grid-corner.png?v=2");
  --appearance-grid-cell: 48px;
  --appearance-panel-opacity: calc(100% - var(--appearance-panel-transparency, 0%));
  --appearance-panel-fill: color-mix(in srgb, var(--panel) var(--appearance-panel-opacity), transparent);
  --appearance-raised-panel-fill: color-mix(in srgb, var(--panel-2) var(--appearance-panel-opacity), transparent);
}

:root[data-aegis-custom-surfaces] {
  --nav: color-mix(in srgb, var(--bg) 62%, var(--panel));
  --panel-2: color-mix(in srgb, var(--panel) 91%, var(--ink));
  --line: color-mix(in srgb, var(--panel) 85%, var(--ink));
  --line-strong: color-mix(in srgb, var(--panel) 72%, var(--ink));
}

:root[data-aegis-wallpaper]:not([data-aegis-wallpaper="none"], [data-aegis-wallpaper="grid"]) .workspace {
  background-image: linear-gradient(#090a0c38, #090a0c62), var(--appearance-wallpaper);
  background-position: center;
  background-size: cover;
}

:root[data-aegis-wallpaper="grid"] .workspace {
  background-image:
    var(--appearance-wallpaper),
    var(--appearance-grid-corner),
    linear-gradient(rgba(148, 163, 184, 0.055) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148, 163, 184, 0.055) 1px, transparent 1px);
  background-repeat: no-repeat, no-repeat, repeat, repeat;
  background-size: 1104px auto, 192px auto,
    var(--appearance-grid-cell) var(--appearance-grid-cell),
    var(--appearance-grid-cell) var(--appearance-grid-cell);
  background-position: center top, left bottom, left top, left top;
  background-position:
    round(down, 50%, var(--appearance-grid-cell)) 0,
    0 round(down, 100%, var(--appearance-grid-cell)),
    0 0,
    0 0;
}

:root[data-aegis-wallpaper]:not([data-aegis-wallpaper="none"]) .workspace :is(
  .user-dashboard-shell, .user-dashboard-worksurface, .settings-shell,
  .workflow-screen-shell, .automation-screen, .notifications-shell
) {
  background-color: transparent;
}

:root[data-aegis-wallpaper="grid"] .user-dashboard-grid-lines {
  background-image: none;
}

.appearance-settings {
  display: grid;
  gap: 22px;
}

.appearance-settings h4,
.appearance-editor h4 {
  margin: 0;
  color: var(--ink-strong);
  font-size: 0.95rem;
}

.appearance-presets,
.appearance-editor-section {
  display: grid;
  gap: 14px;
  align-content: start;
  min-width: 0;
}

.appearance-theme-header,
.appearance-theme-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.appearance-theme-header {
  justify-content: space-between;
}

.appearance-theme-actions button[hidden],
.appearance-preset-state [hidden] {
  display: none;
}

.appearance-theme-actions button,
.settings-text-dialog footer button {
  font-size: 0.82rem;
  font-weight: 400;
}

.settings-text-dialog .shell-dialog-field input {
  min-height: 38px;
  border-color: var(--line-strong);
  border-radius: var(--radius);
  color: var(--ink-strong);
  background: var(--bg);
}

.settings-text-dialog footer button {
  min-height: 36px;
}

.settings-text-dialog .settings-save-button.danger {
  color: #160607;
  background: var(--danger);
}

.appearance-theme-actions button:focus-visible,
.settings-text-dialog :is(input, button):focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.appearance-preset-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.appearance-preset {
  position: relative;
  display: grid;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--appearance-panel-fill);
  text-align: left;
}

.appearance-preset:hover {
  border-color: var(--line-strong);
}

.appearance-preset[data-appearance-active="true"] {
  border-color: var(--accent);
}

.appearance-preset:has(.appearance-preset-select[aria-pressed="true"]) {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.appearance-preset-select {
  display: block;
  width: 100%;
  padding: 0;
  background: transparent;
  cursor: pointer;
}

.appearance-preset-select::after {
  position: absolute;
  inset: 0;
  content: "";
}

.appearance-preset-select:focus-visible {
  outline: none;
}

.appearance-preset:has(.appearance-preset-select:focus-visible),
.appearance-card-set:focus-visible,
.appearance-card-icon:focus-visible,
.appearance-color-control:focus-within,
.appearance-wallpaper-controls :is(select, .appearance-upload):focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.appearance-preset-preview {
  display: grid;
  min-height: 138px;
  padding: 18px 20px;
  place-items: center;
  background-color: var(--preset-bg);
  background-image: linear-gradient(#090a0c18, #090a0c60), var(--preset-wallpaper);
  background-position: center;
  background-size: cover;
}

.appearance-preset[data-appearance-wallpaper="grid"] .appearance-preset-preview {
  background:
    var(--preset-wallpaper) center top / 552px auto no-repeat,
    var(--preset-bg) var(--appearance-grid-corner) left bottom / 96px auto no-repeat;
  background-position: round(down, 50%, 24px) 0, 0 round(down, 100%, 24px);
}

.appearance-mini-window {
  display: grid;
  grid-template-columns: 25% 1fr;
  width: min(100%, 202px);
  aspect-ratio: 2 / 1;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--preset-accent) 35%, var(--preset-surface));
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--preset-bg) 86%, transparent);
  box-shadow: 0 10px 24px #0006;
}

.appearance-mini-sidebar {
  display: grid;
  gap: 6px;
  align-content: start;
  padding: 10px 7px;
  background: var(--preset-surface);
}

.appearance-mini-sidebar i {
  height: 4px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--preset-surface) 70%, white);
}

.appearance-mini-sidebar i:first-child {
  width: 55%;
  background: var(--preset-accent);
}

.appearance-mini-content {
  display: grid;
  grid-template-rows: 7px 1fr;
  gap: 9px;
  padding: 12px 9%;
}

.appearance-mini-content i:first-child {
  width: 44%;
  border-radius: 4px;
  background: var(--preset-accent);
}

.appearance-mini-content i:last-child {
  border: 1px solid color-mix(in srgb, var(--preset-surface) 80%, white);
  border-radius: 4px;
  background: var(--preset-surface);
}

.appearance-preset-label {
  display: flex;
  height: 50px;
  padding: 8px 12px;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  font-size: 0.88rem;
}

.appearance-preset-label strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.appearance-preset-state {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: flex-end;
  gap: 5px 8px;
  font-size: 0.75rem;
}

.appearance-selected {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--accent);
}

.appearance-modified,
.appearance-draft-label,
.appearance-preview-label {
  color: var(--muted);
}

.appearance-card-set {
  position: relative;
  padding: 0;
  color: var(--accent);
  background: transparent;
  text-decoration: underline;
  cursor: pointer;
}

.appearance-card-icon {
  position: relative;
  width: 28px;
  height: 28px;
  color: var(--muted);
  background: transparent;
}

.appearance-preset-delete:hover {
  color: var(--danger);
}

.appearance-editor {
  width: min(620px, calc(100% - 28px));
  max-height: calc(100dvh - 28px);
  margin: auto;
  color: var(--ink);
}

.appearance-editor:not([open]) {
  display: none;
}

.appearance-editor::backdrop {
  background: rgba(0, 0, 0, 0.42);
}

.appearance-editor-section {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
}

.appearance-color-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 12px;
}

.appearance-color {
  display: grid;
  min-width: 0;
  gap: 6px;
  color: var(--muted);
  font-size: 0.79rem;
}

.appearance-color-control {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr);
  align-items: center;
  min-height: 38px;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  background: var(--bg);
}

.appearance-color-control input {
  min-width: 0;
  border: 0;
  color: var(--ink-strong);
  background: transparent;
}

.appearance-color-control input[type="color"] {
  width: 36px;
  height: 34px;
  padding: 5px 6px;
  cursor: pointer;
}

.appearance-color-control input[type="text"] {
  padding: 6px 4px 6px 0;
  outline: none;
  font: 0.78rem ui-monospace, monospace;
}

.appearance-transparency {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px 10px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  color: var(--ink);
  font-size: 0.82rem;
}

.appearance-transparency input {
  grid-column: 1 / -1;
  width: 100%;
  min-height: 24px;
  margin: 0;
  accent-color: var(--accent);
}

.appearance-transparency span {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.appearance-wallpaper-preview {
  display: grid;
  place-items: center;
  min-height: 104px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background-color: var(--preview-background);
  background-image: var(--preview-wallpaper);
  background-position: center;
  background-size: cover;
}

.appearance-panel-preview {
  display: flex;
  width: min(100%, 240px);
  min-height: 56px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid color-mix(in srgb, var(--preview-panel) 72%, var(--preview-accent));
  border-radius: 6px;
  color: var(--ink-strong);
  background: color-mix(in srgb, var(--preview-panel) calc(100% - var(--preview-transparency)), transparent);
  font-size: 0.8rem;
}

.appearance-panel-preview .brand-emblem {
  width: 18px;
  height: 18px;
  background: var(--preview-accent);
}

.appearance-wallpaper-preview[data-preview-wallpaper="grid"] {
  background-image: var(--preview-wallpaper), var(--appearance-grid-corner);
  background-position: center top, left bottom;
  background-position: round(down, 50%, 24px) 0, 0 round(down, 100%, 24px);
  background-repeat: no-repeat;
  background-size: 552px auto, 96px auto;
}

.appearance-wallpaper-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.appearance-wallpaper-controls select,
.appearance-upload {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 6px 10px;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  color: var(--ink);
  background: var(--panel-2);
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}

.appearance-upload {
  position: relative;
}

.appearance-upload input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.appearance-editor-feedback {
  display: grid;
  gap: 8px;
}

.appearance-editor-feedback > .appearance-status {
  min-height: 1.1em;
}

.appearance-status {
  color: var(--muted);
  font-size: 0.8rem;
}

@media (max-width: 1050px) {
  .appearance-preset-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .appearance-preset-grid {
    grid-template-columns: 1fr;
  }

  .appearance-preset-preview {
    min-height: 94px;
    padding: 10px;
  }
}
`;

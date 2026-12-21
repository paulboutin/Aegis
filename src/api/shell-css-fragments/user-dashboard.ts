import { SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CSS } from "./user-dashboard-planner-calendar";

export const SHELL_USER_DASHBOARD_CSS = `
.dashboard-view.active-view {
  overflow: hidden;
}

.dashboard-screen {
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.user-dashboard-shell {
  min-width: 0;
  min-height: 0;
  height: 100%;
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr);
  background: var(--bg);
}

.user-dashboard-shell.tabs-right {
  grid-template-columns: minmax(0, 1fr) 58px;
}

.user-dashboard-shell.tabs-right .user-dashboard-tabs {
  grid-column: 2;
  grid-row: 1;
  border-right: 0;
  border-left: 1px solid var(--line);
}

.user-dashboard-shell.tabs-right .user-dashboard-main {
  grid-column: 1;
  grid-row: 1;
}

.user-dashboard-tabs {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 8px;
  border-right: 1px solid var(--line);
  background: var(--nav);
  overflow: auto;
}

.user-dashboard-tab {
  width: 42px;
  min-height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: var(--radius);
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}

.user-dashboard-tab:hover,
.user-dashboard-tab.active {
  color: var(--ink);
  border-color: var(--line);
  background: var(--panel-2);
}

.user-dashboard-tab.active {
  color: var(--accent);
  border-color: rgba(var(--accent-rgb), 0.36);
  background: rgba(var(--accent-rgb), 0.08);
}

.user-dashboard-tab span {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

.user-dashboard-tab.add {
  margin-top: auto;
}

.user-dashboard-main {
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  position: relative;
}

.user-dashboard-header {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--nav) 72%, transparent);
}

.user-dashboard-title-group {
  min-width: 220px;
  display: grid;
  gap: 4px;
}

.user-dashboard-title-row {
  min-width: 0;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
}

.user-dashboard-title-row > i {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.user-dashboard-title-group input {
  width: min(440px, 46vw);
  min-width: 0;
  height: 38px;
  padding: 0;
  border: 0;
  color: var(--ink-strong);
  background: transparent;
  font-size: 1.35rem;
  font-weight: 780;
  outline: none;
}

.user-dashboard-title-group input:disabled {
  color: var(--ink);
  opacity: 1;
}

.user-dashboard-title-group input:focus {
  box-shadow: inset 0 -1px 0 var(--accent);
}

.user-dashboard-save-state {
  min-width: 0;
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  padding: 0 8px;
  color: var(--quiet);
  font-size: 0.76rem;
  font-weight: 750;
}

.user-dashboard-worksurface {
  min-width: 0;
  min-height: 0;
  overflow: auto;
  background: var(--bg);
}

.user-dashboard-canvas {
  position: relative;
  min-width: 100%;
  min-height: 100%;
}

.user-dashboard-grid-lines {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image:
    linear-gradient(rgba(148, 163, 184, 0.055) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148, 163, 184, 0.055) 1px, transparent 1px);
  background-size: 24px 24px;
}

.user-dashboard-component {
  position: absolute;
  min-width: 240px;
  min-height: 140px;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--appearance-panel-fill);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
  overflow: hidden;
}

.user-dashboard-component.interacting {
  z-index: 20;
  border-color: rgba(61, 220, 151, 0.46);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.34);
  user-select: none;
}

.user-dashboard-component.collapsed {
  min-height: 54px;
  grid-template-rows: auto;
}

.user-dashboard-component-header {
  position: relative;
  z-index: 1;
  min-width: 0;
  height: 46px;
  display: grid;
  grid-template-columns: 18px 28px minmax(0, 1fr) auto 26px;
  align-items: center;
  gap: 7px;
  padding: 7px 9px;
  border-bottom: 1px solid var(--line);
  background: rgba(9, 10, 12, 0.24);
}

.user-dashboard-shell.locked .user-dashboard-component-header {
  grid-template-columns: 28px minmax(0, 1fr) auto;
}

.user-dashboard-unlocked-control {
  opacity: 0;
  transition: opacity 0.12s ease;
}

.user-dashboard-shell:not(.locked) .user-dashboard-unlocked-control {
  pointer-events: auto;
  opacity: 1;
}

.user-dashboard-component.collapsed .user-dashboard-component-header {
  border-bottom: 0;
}

.user-dashboard-component-drag {
  width: 18px;
  height: 28px;
  display: grid;
  place-items: center;
  color: var(--quiet);
  cursor: grab;
  font-size: 0.74rem;
}

.user-dashboard-component-drag:active {
  cursor: grabbing;
}

.user-dashboard-shell.locked .user-dashboard-component-drag,
.user-dashboard-shell.locked .user-dashboard-resize-handle,
.user-dashboard-shell.locked .user-dashboard-component-header > .user-dashboard-unlocked-control {
  display: none;
}

.user-dashboard-shell.locked .user-dashboard-component-drag,
.user-dashboard-shell.locked .user-dashboard-resize-handle {
  pointer-events: none;
  cursor: default;
  opacity: 0;
}

.user-dashboard-component-icon {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
  font-size: 0.8rem;
}

.user-dashboard-component-title {
  min-width: 0;
  display: grid;
  gap: 2px;
}

.user-dashboard-component-actions {
  min-width: 0;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
  flex-wrap: nowrap;
}

.user-dashboard-component-actions .panel-icon {
  width: 26px;
  height: 26px;
  min-height: 26px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.8rem;
}

.user-dashboard-component-actions .panel-icon:hover {
  color: var(--accent);
}

.user-dashboard-reconnect-chip {
  min-height: 24px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 8px;
  border: 1px solid rgba(245, 158, 11, 0.34);
  border-radius: 999px;
  color: #fbbf24;
  background: rgba(245, 158, 11, 0.1);
  font-size: 0.68rem;
  font-weight: 800;
  line-height: 1;
  cursor: pointer;
}

.user-dashboard-reconnect-chip:hover {
  border-color: rgba(245, 158, 11, 0.58);
  background: rgba(245, 158, 11, 0.16);
}

.user-dashboard-component-refresh {
  min-width: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.user-dashboard-component-header > .panel-icon {
  width: 26px;
  height: 26px;
  min-height: 26px;
  font-size: 0.8rem;
}

.user-dashboard-component-header b,
.user-dashboard-component-header small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-component-header b {
  font-size: 0.88rem;
}

.user-dashboard-component-header small {
  color: var(--muted);
  font-size: 0.72rem;
}

.user-dashboard-component-body {
  position: relative;
  z-index: 2;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  padding: 12px;
}

.user-dashboard-component:has(.planner-priority-selector:hover),
.user-dashboard-component:has(.planner-priority-selector:focus-within),
.user-dashboard-component:has(.planner-duration-picker:hover),
.user-dashboard-component:has(.planner-duration-picker:focus-within),
.user-dashboard-component:has(.planner-task-duration-control.custom-open:hover),
.user-dashboard-component:has(.planner-task-duration-control.custom-open:focus-within) {
  z-index: 200;
  overflow: visible;
}

.user-dashboard-component:has(.planner-priority-selector:hover) .user-dashboard-component-body,
.user-dashboard-component:has(.planner-priority-selector:focus-within) .user-dashboard-component-body,
.user-dashboard-component:has(.planner-duration-picker:hover) .user-dashboard-component-body,
.user-dashboard-component:has(.planner-duration-picker:focus-within) .user-dashboard-component-body,
.user-dashboard-component:has(.planner-task-duration-control.custom-open:hover) .user-dashboard-component-body,
.user-dashboard-component:has(.planner-task-duration-control.custom-open:focus-within) .user-dashboard-component-body {
  overflow: visible;
}

.user-dashboard-component-body.calendar-body {
  height: 100%;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  align-items: stretch;
  overflow: hidden;
}

.user-dashboard-component-body.planner-schedule-body {
  height: 100%;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  overflow: hidden;
}

.user-dashboard-component.settings-open {
  grid-template-rows: auto minmax(0, 1fr) auto;
}

.user-dashboard-component-settings {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  gap: 8px;
  align-items: end;
  padding: 10px;
  border-top: 1px solid var(--line);
  background: rgba(9, 10, 12, 0.34);
}

.user-dashboard-component-settings label {
  min-width: 0;
  display: grid;
  gap: 5px;
  color: var(--muted);
  font-size: 0.72rem;
}

.user-dashboard-component-settings input,
.user-dashboard-component-settings select,
.user-dashboard-component-body textarea {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.45);
  outline: none;
}

.user-dashboard-component-settings input,
.user-dashboard-component-settings select {
  height: 34px;
  padding: 0 9px;
}

.user-dashboard-menu-time-range {
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.user-dashboard-component-body textarea {
  min-height: 100%;
  height: 100%;
  resize: none;
  padding: 10px;
  line-height: 1.45;
}

.user-dashboard-resize-handle {
  position: absolute;
  z-index: 3;
  right: 0;
  bottom: 0;
  width: 18px;
  height: 18px;
  cursor: nwse-resize;
}

.user-dashboard-resize-handle::after {
  content: "";
  position: absolute;
  right: 5px;
  bottom: 5px;
  width: 8px;
  height: 8px;
  border-right: 2px solid var(--quiet);
  border-bottom: 2px solid var(--quiet);
}

.user-dashboard-stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.user-dashboard-stat-grid article {
  min-width: 0;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  grid-template-rows: auto auto;
  gap: 2px 10px;
  align-items: center;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.26);
}

.user-dashboard-stat-grid span {
  grid-row: 1 / 3;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.user-dashboard-stat-grid b {
  font-size: 1.2rem;
}

.user-dashboard-stat-grid small,
.user-dashboard-row-list small,
.user-dashboard-row-list p,
.user-dashboard-feature-shell p,
.user-dashboard-meta-line {
  color: var(--muted);
}

.user-dashboard-activity-stack {
  display: grid;
  gap: 10px;
}

.user-dashboard-meta-line {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.75rem;
}

.user-dashboard-row-list {
  display: grid;
  gap: 8px;
}

.user-dashboard-row-list article {
  min-width: 0;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.user-dashboard-row-list article > span {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(255, 255, 255, 0.03);
}

.user-dashboard-row-list div {
  min-width: 0;
  display: grid;
  gap: 3px;
}

.user-dashboard-row-list b,
.user-dashboard-row-list small,
.user-dashboard-row-list p {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-row-list p {
  margin: 0;
  font-size: 0.75rem;
}

.planner-source-list .planner-source-group-card {
  grid-template-columns: 34px minmax(0, 1fr);
  align-items: start;
}

.planner-source-group-rows {
  display: grid;
  gap: 6px;
  margin-top: 7px;
}

.planner-source-group-row {
  min-width: 0;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  padding: 7px;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.025);
}

.planner-source-group-row > span {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 7px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.03);
}

.planner-source-group-row div {
  min-width: 0;
}

.planner-source-group-row b,
.planner-source-group-row small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-feature-shell,
.user-dashboard-empty {
  min-height: 100%;
  display: grid;
  align-content: center;
  justify-items: start;
  gap: 10px;
  padding: 6px;
}

.user-dashboard-feature-shell > span {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(var(--accent-rgb), 0.28);
  border-radius: var(--radius);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

.user-dashboard-feature-shell p {
  max-width: 44ch;
  line-height: 1.45;
}

.user-dashboard-empty {
  color: var(--muted);
  font-size: 0.86rem;
}

.user-dashboard-reconnect-list {
  width: min(100%, 420px);
  display: grid;
  gap: 8px;
}

.user-dashboard-reconnect-list > b {
  color: var(--ink);
  font-size: 0.82rem;
}

.user-dashboard-reconnect-list article {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.user-dashboard-reconnect-list article > span {
  min-width: 0;
  display: grid;
  gap: 2px;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.user-dashboard-reconnect-list small {
  color: var(--warning);
  font-size: 0.72rem;
}

.user-dashboard-reconnect-list .settings-secondary-button {
  min-height: 32px;
  padding: 0 10px;
}

.user-dashboard-context-menu {
  position: absolute;
  z-index: 20000;
  width: 286px;
  background: rgb(20, 24, 32);
}

.user-dashboard-context-menu.workflow-context-menu {
  z-index: 20000;
  background: rgb(20, 24, 32);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.user-dashboard-context-menu.component-settings {
  width: min(360px, calc(100vw - 48px));
}

.user-dashboard-context-menu.planner-task-filters,
.user-dashboard-context-menu.planner-chat-filters {
  width: min(360px, calc(100vw - 48px));
}

.user-dashboard-menu-form {
  display: grid;
  gap: 8px;
  padding: 4px 0 8px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
}

.user-dashboard-menu-form label {
  min-width: 0;
  display: grid;
  gap: 5px;
  padding: 0 6px;
  color: var(--muted);
  font-size: 0.72rem;
}

.user-dashboard-menu-form label > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.72rem;
}

.user-dashboard-account-colors {
  min-width: 0;
  display: grid;
  gap: 7px;
  margin: 0 6px;
  padding: 8px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: var(--radius);
}

.user-dashboard-account-colors legend {
  padding: 0 4px;
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 780;
}

.user-dashboard-account-color-row {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(96px, 116px);
  align-items: center;
  gap: 8px;
}

.user-dashboard-account-color-row > span {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-menu-form input,
.user-dashboard-menu-form select {
  width: 100%;
  min-width: 0;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgb(9, 10, 12);
  outline: none;
}

.user-dashboard-context-menu.workflow-context-menu .user-dashboard-menu-form input,
.user-dashboard-context-menu.workflow-context-menu .user-dashboard-menu-form select {
  background: rgb(9, 10, 12);
}

.user-dashboard-menu-form input,
.user-dashboard-menu-form select:not([multiple]) {
  height: 34px;
}

.user-dashboard-menu-form select[multiple] {
  min-height: 86px;
  padding: 6px;
}

.user-dashboard-menu-form select[multiple] option {
  padding: 4px 6px;
}

.user-dashboard-menu-form small {
  color: var(--quiet);
  line-height: 1.35;
}

${SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CSS}

.planner-task-list article.planner-task-card {
  position: relative;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  align-items: stretch;
  overflow: visible;
  padding: 8px 40px 8px 10px;
  transition: border-color 0.16s ease, opacity 0.16s ease, transform 0.16s ease;
}

.planner-task-list article.planner-task-card.dragging {
  z-index: 20;
  opacity: 0.82;
  cursor: grabbing;
  transition: none;
}

.planner-task-list article.planner-task-card.drop-before {
  box-shadow: inset 0 2px 0 rgba(96, 165, 250, 0.78);
}

.planner-task-list article.planner-task-card.drop-after {
  box-shadow: inset 0 -2px 0 rgba(96, 165, 250, 0.78);
}

.planner-task-list article.planner-task-card.done {
  opacity: 0.82;
}

.planner-task-body {
  min-width: 0;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) 68px;
  gap: 10px;
  align-items: center;
}

.planner-task-left-rail {
  display: grid;
  grid-template-rows: 28px 28px;
  gap: 8px;
  align-content: start;
  justify-items: center;
}

.planner-task-editor {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(112px, 1fr) 32px 88px 70px auto;
  gap: 6px;
  align-items: center;
}

.planner-task-main {
  min-width: 0;
  display: grid;
  gap: 5px;
}

.planner-task-meta {
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 9px;
  color: var(--muted);
  font-size: 0.76rem;
}

.planner-task-meta span {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.planner-task-meta i {
  color: rgba(148, 163, 184, 0.78);
  font-size: 0.72rem;
}

.planner-task-title-row {
  min-width: 0;
  display: flex !important;
  align-items: center;
  gap: 6px;
}

.planner-task-title-button {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: 1 1 auto;
  border: 0;
  padding: 0;
  color: var(--ink);
  background: transparent;
  font: inherit;
  font-weight: 800;
  text-align: left;
}

.planner-task-title-button:hover {
  color: var(--accent);
}

.planner-task-title-text {
  position: relative;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-task-card.done .planner-task-title-text::after {
  content: "";
  position: absolute;
  left: 0;
  top: 54%;
  width: 100%;
  height: 2px;
  border-radius: 999px;
  background: #000;
}

.planner-task-card.done.strike-animated .planner-task-title-text::after {
  animation: plannerTaskStrike 420ms ease-out both;
}

@keyframes plannerTaskStrike {
  from {
    width: 0;
  }
  to {
    width: 100%;
  }
}

.planner-task-priority-dot {
  width: 10px;
  min-width: 10px;
  height: 10px;
  border-radius: 999px;
  background: #f59e0b;
}

.planner-task-priority-dot.priority-high {
  background: #ef4444;
}

.planner-task-priority-dot.priority-medium {
  background: #f59e0b;
}

.planner-task-priority-dot.priority-low {
  background: #3b82f6;
}

.planner-task-schedule-grid {
  width: 68px;
  height: 68px;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: repeat(3, 18px);
  grid-template-rows: repeat(3, 18px);
  gap: 0;
  place-content: stretch;
  justify-content: space-between;
  align-content: space-between;
  padding: 4px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.58);
}

.planner-task-schedule-grid button,
.planner-task-schedule-grid span {
  width: 18px;
  height: 18px;
}

.planner-task-schedule-grid button {
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 3px;
  color: rgba(148, 163, 184, 0.9);
  background: transparent;
  font-size: 0.94rem;
  line-height: 1;
  padding: 0;
}

.planner-task-schedule-grid button:hover,
.planner-task-schedule-grid button:focus-visible {
  color: var(--accent);
  background: rgba(96, 165, 250, 0.12);
}

.planner-task-sort-handle.panel-icon,
.planner-task-side-action.panel-icon {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  color: var(--muted);
  background: transparent;
}

.planner-task-sort-handle.panel-icon {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 28px;
  height: auto;
  min-height: 0;
  border-left: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 0 var(--radius) var(--radius) 0;
  cursor: grab;
}

.planner-task-sort-handle.panel-icon i {
  font-size: 0.96rem;
}

.planner-task-side-action.archive {
  color: rgba(148, 163, 184, 0.72);
}

.planner-task-quick-controls {
  min-width: 0;
  display: grid;
  grid-template-columns: 28px minmax(120px, 1fr);
  gap: 10px;
  align-items: end;
}

.planner-priority-selector {
  position: relative;
  z-index: 20;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
}

.planner-priority-current {
  width: 18px;
  min-width: 18px;
  height: 18px;
  min-height: 18px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid rgba(226, 232, 240, 0.8);
  border-radius: 999px;
  background: transparent;
  box-shadow: none;
}

.planner-priority-current span,
.planner-priority-choice span {
  display: block;
  flex: 0 0 9px;
  width: 9px;
  min-width: 9px;
  height: 9px;
  min-height: 9px;
  border-radius: 999px;
  background: #f59e0b;
}

.planner-priority-current span {
  transform: none;
}

.planner-priority-selector.priority-high .planner-priority-current span,
.planner-priority-choice.priority-high span {
  background: #ef4444;
}

.planner-priority-selector.priority-medium .planner-priority-current span,
.planner-priority-choice.priority-medium span {
  background: #f59e0b;
}

.planner-priority-selector.priority-low .planner-priority-current span,
.planner-priority-choice.priority-low span {
  background: #3b82f6;
}

.planner-priority-menu {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 500;
  width: 116px;
  display: grid;
  gap: 2px;
  padding: 5px;
  border: 1px solid rgba(96, 165, 250, 0.42);
  border-radius: 8px;
  background: #0f1218;
  box-shadow: 0 18px 36px rgba(0, 0, 0, 0.38);
  opacity: 0;
  pointer-events: none;
  transform: translate(-12px, -50%) scale(0.96);
  transition: opacity 120ms ease, transform 120ms ease;
}

.planner-priority-selector:hover .planner-priority-menu,
.planner-priority-selector:focus-within .planner-priority-menu {
  opacity: 1;
  pointer-events: auto;
  transform: translate(-12px, -50%) scale(1);
}

.planner-priority-selector.selection-closed .planner-priority-menu {
  opacity: 0;
  pointer-events: none;
  transform: translate(-12px, -50%) scale(0.96);
}

.planner-priority-choice {
  height: 24px;
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  gap: 7px;
  align-items: center;
  border: 0;
  border-radius: 5px;
  color: var(--muted);
  background: transparent;
  font-size: 0.72rem;
  font-weight: 800;
  text-align: left;
}

.planner-priority-choice.active {
  color: var(--text);
  background: rgba(96, 165, 250, 0.1);
}

.planner-priority-choice:hover {
  color: var(--text);
  background: rgba(148, 163, 184, 0.12);
}

.planner-task-duration-control {
  position: relative;
  min-width: 0;
  display: block;
  padding-top: 16px;
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 800;
}

.planner-task-duration-control span {
  position: absolute;
  top: 0;
  left: var(--duration-position, 50%);
  transform: translateX(-50%);
  white-space: nowrap;
}

.planner-task-duration-control input[type="range"] {
  width: 100%;
  min-width: 0;
  accent-color: #60a5fa;
}

.planner-duration-picker {
  position: relative;
  z-index: 20;
  min-width: 0;
}

.planner-duration-current {
  width: 100%;
  min-width: 0;
  height: 30px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 7px;
  color: var(--text);
  background: rgba(15, 23, 42, 0.82);
  font-size: 0.74rem;
  font-weight: 800;
}

.planner-duration-menu {
  position: absolute;
  top: 50%;
  left: 0;
  z-index: 500;
  width: 88px;
  max-height: 192px;
  overflow-y: auto;
  display: grid;
  gap: 2px;
  padding: 5px;
  border: 1px solid rgba(96, 165, 250, 0.42);
  border-radius: 8px;
  background: #0f1218;
  box-shadow: 0 18px 36px rgba(0, 0, 0, 0.38);
  opacity: 0;
  pointer-events: none;
  transform: translateY(-50%) scale(0.96);
  transition: opacity 120ms ease, transform 120ms ease;
}

.planner-duration-picker:hover .planner-duration-menu,
.planner-duration-picker:focus-within .planner-duration-menu {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(-50%) scale(1);
}

.planner-duration-picker.selection-closed .planner-duration-menu {
  opacity: 0;
  pointer-events: none;
  transform: translateY(-50%) scale(0.96);
}

.planner-duration-menu button {
  height: 24px;
  border: 0;
  border-radius: 5px;
  color: var(--muted);
  background: transparent;
  font-size: 0.72rem;
  font-weight: 800;
  text-align: left;
}

.planner-duration-menu button.active,
.planner-duration-menu button:hover {
  color: var(--text);
  background: rgba(96, 165, 250, 0.1);
}

.planner-duration-custom-wheel {
  position: absolute;
  top: calc(100% + 5px);
  right: 0;
  z-index: 700;
  width: 116px;
  max-height: 164px;
  overflow-y: auto;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 5px;
  border: 1px solid rgba(96, 165, 250, 0.42);
  border-radius: 8px;
  background: #2f3134;
  box-shadow: 0 18px 36px rgba(0, 0, 0, 0.42);
  opacity: 0;
  pointer-events: none;
  transform: translateY(-4px) scale(0.98);
  transition: opacity 120ms ease, transform 120ms ease;
}

.planner-duration-picker.custom-open:hover .planner-duration-custom-wheel,
.planner-duration-picker.custom-open:focus-within .planner-duration-custom-wheel,
.planner-task-duration-control.custom-open:hover .planner-duration-custom-wheel,
.planner-task-duration-control.custom-open:focus-within .planner-duration-custom-wheel {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0) scale(1);
}

.planner-duration-wheel-column {
  display: grid;
  gap: 2px;
}

.planner-duration-wheel-column button {
  height: 24px;
  border: 0;
  border-radius: 3px;
  color: #f8fafc;
  background: transparent;
  font: 800 0.78rem var(--font-ui);
  text-align: center;
}

.planner-duration-wheel-column button.active {
  color: #0f172a;
  background: #bfdbfe;
}

.planner-duration-wheel-column button:hover {
  color: #f8fafc;
  background: rgba(148, 163, 184, 0.24);
}

.planner-date-compact {
  position: relative;
  min-width: 0;
  display: block;
}

.planner-task-create {
  margin-bottom: 8px;
  padding: 8px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.02);
}

.planner-task-editor input,
.planner-task-editor select {
  width: 100%;
  min-width: 0;
  height: 30px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 7px;
  background: rgba(15, 23, 42, 0.82);
  color: var(--text);
  font-size: 0.78rem;
  padding: 0 8px;
}

.planner-task-editor .planner-date-compact > input[type="text"] {
  padding-right: 30px;
  border-radius: 7px;
}

.planner-task-editor .planner-date-picker-button.panel-icon {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 26px;
  min-width: 26px;
  height: 26px;
  min-height: 26px;
  padding: 0;
  border-radius: 6px;
  color: var(--muted);
  border: 0;
  background: transparent;
}

.planner-task-editor .planner-date-picker-button.panel-icon:hover {
  color: var(--accent);
  background: rgba(96, 165, 250, 0.1);
}

.planner-date-native {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 1px !important;
  height: 1px !important;
  min-width: 1px !important;
  min-height: 1px !important;
  padding: 0 !important;
  border: 0 !important;
  opacity: 0;
  pointer-events: none;
}

.planner-task-editor .planner-task-duration-control {
  height: 30px;
}

.planner-task-edit-row {
  grid-template-columns: 34px minmax(0, 1fr) auto;
}

.planner-task-edit-row > span {
  color: var(--muted);
}

.planner-task-edit-overlay {
  position: fixed;
  inset: 0;
  z-index: 30000;
  display: grid;
  place-items: center;
  padding: 24px;
}

.planner-task-edit-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: transparent;
}

.planner-task-edit-card {
  position: relative;
  z-index: 1;
  width: min(620px, calc(100vw - 40px));
  max-height: min(720px, calc(100vh - 48px));
  overflow: visible;
  display: grid;
  gap: 14px;
  padding: 16px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 8px;
  color: var(--ink);
  background: rgb(17, 21, 30);
  box-shadow: 0 22px 64px rgba(0, 0, 0, 0.42);
}

.planner-task-edit-card header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: start;
  cursor: grab;
}

.planner-task-edit-card header:active {
  cursor: grabbing;
}

.planner-task-edit-card header button,
.planner-task-edit-card header a,
.planner-task-edit-card header input,
.planner-task-edit-card header select,
.planner-task-edit-card header textarea {
  cursor: pointer;
}

.planner-task-edit-card header b,
.planner-task-edit-card header small {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-task-edit-card header small {
  color: var(--muted);
}

.planner-task-edit-card .planner-task-edit-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  padding: 0;
  border: 0;
  background: transparent;
}

.planner-task-edit-card .planner-task-editor {
  grid-template-columns: minmax(160px, 1fr) 32px 92px 72px 30px;
  align-items: center;
}

.planner-conflict-list article.planner-conflict-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: stretch;
  gap: 10px;
}

.planner-conflict-list article.planner-conflict-suppressed {
  opacity: 0.76;
}

.planner-conflict-list .planner-conflict-event,
.planner-conflict-list .planner-conflict-event-actions {
  min-width: 0;
  display: flex;
  align-items: center;
}

.planner-conflict-list .planner-conflict-event-actions {
  flex: 0 0 auto;
  gap: 3px;
}

.planner-conflict-day-label {
  color: var(--muted);
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.planner-conflict-list .planner-conflict-timeline {
  position: relative;
  min-width: 0;
  height: 112px;
  overflow: hidden;
  border: 0;
  border-radius: 7px;
  background: transparent;
}

.planner-conflict-list .planner-conflict-event {
  position: absolute;
  top: auto;
  bottom: 20px;
  left: var(--conflict-left);
  width: var(--conflict-width);
  height: calc(100% - 20px);
  min-width: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto auto;
  align-content: stretch;
  gap: 2px;
  padding: 7px;
  border: 1px solid rgba(45, 212, 191, 0.34);
  border-radius: 6px;
  color: var(--ink);
  background: rgba(13, 148, 136, 0.2);
  box-shadow: 0 0 0 1px rgba(3, 7, 18, 0.38);
  z-index: var(--conflict-z-index, 2);
}

.planner-conflict-event.event-position-middle {
  justify-items: center;
  text-align: center;
}

.planner-conflict-event.event-reduced {
  height: calc(100% - 38px);
}

.planner-conflict-event.event-position-last {
  justify-items: end;
  text-align: right;
}

.planner-conflict-event.meeting {
  border-color: rgba(45, 212, 191, 0.34);
  background: rgba(13, 148, 136, 0.2);
}

.planner-conflict-event.appointment {
  border-color: rgba(96, 165, 250, 0.36);
  background: rgba(37, 99, 235, 0.22);
}

.planner-conflict-event.event {
  border-color: rgba(196, 181, 253, 0.36);
  background: rgba(109, 40, 217, 0.2);
}

.planner-conflict-event.time-off {
  border-color: rgba(167, 139, 250, 0.4);
  background: rgba(91, 33, 182, 0.24);
}

.planner-conflict-event.birthday {
  border-color: rgba(249, 168, 212, 0.4);
  background: rgba(190, 24, 93, 0.2);
}

.planner-conflict-event.holiday {
  border-color: rgba(103, 232, 249, 0.38);
  background: rgba(8, 145, 178, 0.2);
}

.planner-conflict-suppressed .planner-conflict-event {
  filter: saturate(0.72);
}

.planner-conflict-event.recommended {
  border-color: rgba(96, 165, 250, 0.58);
  box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.22);
}

.planner-conflict-event-title {
  order: 1;
  min-width: 0;
  align-self: start;
  justify-self: stretch;
  padding: 0;
  border: 0;
  color: inherit;
  background: transparent;
  text-align: left;
}

.planner-conflict-event-title:hover {
  color: var(--accent);
  background: transparent;
}

.planner-conflict-event.event-position-middle .planner-conflict-event-title {
  text-align: center;
}

.planner-conflict-event.event-position-last .planner-conflict-event-title {
  text-align: right;
}

.planner-conflict-event-title b,
.planner-conflict-event > small {
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-conflict-event-title b {
  display: block;
  font-size: 0.74rem;
  line-height: 1.15;
}

.planner-conflict-event > small {
  order: 3;
  align-self: end;
  color: rgba(226, 232, 240, 0.72);
  font-size: 0.66rem;
}

.planner-conflict-list .planner-conflict-event-actions {
  order: 2;
  align-self: end;
  justify-self: start;
}

.planner-conflict-event.event-position-middle .planner-conflict-event-actions {
  justify-self: center;
}

.planner-conflict-event.event-position-last .planner-conflict-event-actions {
  justify-self: end;
}

.planner-conflict-overlap {
  position: absolute;
  left: calc(var(--conflict-left) + 1px);
  bottom: 0;
  width: calc(var(--conflict-width) - 2px);
  min-width: 52px;
  height: 20px;
  display: grid;
  grid-template-rows: 18px;
  align-items: center;
  justify-items: center;
  gap: 0;
  padding: 0 3px;
  border: 0;
  border-top: 2px solid rgba(251, 191, 36, 0.86);
  border-radius: 0;
  color: #fde68a;
  background: transparent;
  box-shadow: none;
  z-index: 5;
  pointer-events: auto;
}

.planner-conflict-overlap::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 20px;
  height: 92px;
  border-radius: 5px 5px 0 0;
  background: rgba(251, 191, 36, 0.14);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease;
}

.planner-conflict-overlap.hovered::before,
.planner-conflict-overlap:focus-within::before {
  opacity: 1;
}

.planner-conflict-overlap.critical {
  border-top-color: rgba(248, 113, 113, 0.9);
  color: #fecaca;
}

.planner-conflict-overlap.high {
  border-top-color: rgba(251, 146, 60, 0.9);
  color: #fed7aa;
}

.planner-conflict-overlap.low {
  border-top-color: rgba(96, 165, 250, 0.8);
  color: #bfdbfe;
}

.planner-conflict-overlap.informational {
  border-top-color: rgba(52, 211, 153, 0.76);
  color: #bbf7d0;
}

.planner-conflict-overlap span {
  align-self: end;
  transform: translateY(-2px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.64rem;
  font-weight: 850;
  pointer-events: none;
}

.planner-conflict-event-actions .panel-icon,
.planner-conflict-overlap .panel-icon {
  width: 24px;
  height: 24px;
  min-height: 24px;
  color: rgba(226, 232, 240, 0.78);
  background: transparent;
}

.planner-conflict-overlap .panel-icon {
  width: 18px;
  height: 18px;
  min-height: 18px;
  position: absolute;
  top: -46px;
  left: 50%;
  align-self: auto;
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, -50%);
  transition: color 0.12s ease, opacity 0.12s ease;
}

.planner-conflict-overlap.hovered .panel-icon,
.planner-conflict-overlap:focus-within .panel-icon {
  opacity: 1;
  pointer-events: auto;
}

.planner-conflict-event-actions .panel-icon:hover,
.planner-conflict-overlap .panel-icon:hover {
  color: var(--accent);
}

.planner-conflict-bucket-label {
  padding: 4px 2px 0;
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.planner-email-list article {
  grid-template-columns: 34px minmax(0, 1fr) 28px;
}

.planner-task-toggle {
  width: 28px;
  height: 28px;
  border: 0;
  color: var(--muted);
  background: transparent;
}

.planner-task-toggle i {
  grid-area: 1 / 1;
}

.planner-task-toggle .planner-task-toggle-hover,
.planner-task-toggle .planner-task-toggle-done {
  display: none;
}

.planner-task-toggle:hover .planner-task-toggle-empty {
  display: none;
}

.planner-task-toggle:hover .planner-task-toggle-hover {
  display: inline-block;
  color: rgba(148, 163, 184, 0.92);
}

.planner-task-card.done .planner-task-toggle .planner-task-toggle-empty,
.planner-task-card.done .planner-task-toggle .planner-task-toggle-hover {
  display: none;
}

.planner-task-card.done .planner-task-toggle .planner-task-toggle-done {
  display: inline-block;
  color: #22c55e;
}

.user-dashboard-menu-form.planner-task-filters {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

.user-dashboard-menu-form.planner-task-filters select {
  min-width: 0;
}

.planner-task-actions,
.planner-artifact-actions {
  min-width: 0;
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
}

.planner-task-list .planner-task-actions {
  display: flex;
}

.planner-task-actions::-webkit-scrollbar,
.planner-artifact-actions::-webkit-scrollbar {
  display: none;
}

.planner-task-actions .panel-icon,
.planner-artifact-actions .panel-icon {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  color: var(--muted);
  background: transparent;
}

.planner-artifact-overlay {
  position: fixed;
  inset: 0;
  z-index: 30000;
  display: grid;
  place-items: center;
  padding: 24px;
}

.planner-calendar-action-overlay {
  position: fixed;
  inset: 0;
  z-index: 30000;
  display: grid;
  place-items: center;
  padding: 24px;
}

.planner-calendar-create-overlay {
  pointer-events: none;
}

.planner-calendar-create-overlay.overlay-right {
  place-items: center end;
}

.planner-calendar-create-overlay.overlay-left {
  place-items: center start;
}

.planner-artifact-overlay-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: transparent;
  cursor: default;
}

.planner-calendar-action-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: transparent;
  cursor: default;
}

.planner-artifact-overlay-card {
  position: relative;
  z-index: 1;
  width: min(520px, calc(100vw - 40px));
  max-height: min(720px, calc(100vh - 48px));
  overflow: visible;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 16px;
  padding: 18px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 8px;
  color: var(--ink);
  background: rgb(25, 27, 31);
  box-shadow: 0 22px 64px rgba(0, 0, 0, 0.42);
}

.planner-artifact-overlay-content {
  min-height: 0;
  max-height: calc(100vh - 148px);
  overflow-y: auto;
  display: grid;
  align-content: start;
  gap: 16px;
  padding-right: 2px;
  scrollbar-width: thin;
}

.planner-calendar-action-card {
  position: relative;
  z-index: 1;
  width: min(520px, calc(100vw - 40px));
  max-height: min(720px, calc(100vh - 48px));
  overflow: auto;
  display: grid;
  gap: 14px;
  padding: 16px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 8px;
  color: var(--ink);
  background: rgb(25, 27, 31);
  box-shadow: 0 22px 64px rgba(0, 0, 0, 0.42);
}

.planner-artifact-overlay-card header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px;
  cursor: grab;
}

.planner-calendar-action-card header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px;
  cursor: grab;
}

.planner-artifact-overlay-card header:active {
  cursor: grabbing;
}

.planner-calendar-action-card header:active {
  cursor: grabbing;
}

.planner-artifact-overlay-card header button,
.planner-artifact-overlay-card header a,
.planner-artifact-overlay-card header input,
.planner-artifact-overlay-card header select,
.planner-artifact-overlay-card header textarea {
  cursor: pointer;
}

.planner-calendar-action-card header button {
  cursor: pointer;
}

.planner-calendar-action-card header b,
.planner-calendar-action-card header small {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-calendar-action-card header b {
  font-size: 1.02rem;
  line-height: 1.25;
}

.planner-calendar-action-card header small {
  margin-top: 2px;
  color: var(--muted);
  font-size: 0.8rem;
}

.planner-calendar-action-card > header .panel-icon {
  width: 28px;
  height: 28px;
  color: rgba(226, 232, 240, 0.74);
  background: transparent;
}

.planner-calendar-create-card {
  width: min(560px, calc(100vw - 40px));
  pointer-events: auto;
}

.planner-calendar-create-form {
  display: grid;
  gap: 12px;
}

.planner-calendar-create-title {
  height: 38px;
  border: 0;
  border-bottom: 2px solid rgba(147, 197, 253, 0.78);
  color: var(--ink);
  background: transparent;
  font-size: 1.25rem;
  font-weight: 750;
  outline: none;
}

.planner-calendar-create-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.planner-calendar-create-tabs button {
  height: 32px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  color: var(--muted);
  background: transparent;
  font-weight: 800;
  cursor: pointer;
}

.planner-calendar-create-tabs button.active,
.planner-calendar-create-tabs button:hover {
  color: #dbeafe;
  border-color: rgba(96, 165, 250, 0.34);
  background: rgba(14, 116, 144, 0.42);
}

.planner-calendar-create-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.planner-calendar-create-time-row {
  display: grid;
  grid-template-columns: 24px minmax(138px, 1.35fr) minmax(92px, 0.8fr) auto minmax(92px, 0.8fr);
  gap: 8px;
  align-items: center;
}

.planner-calendar-create-time-row > i {
  color: rgba(203, 213, 225, 0.82);
  text-align: center;
}

.planner-calendar-create-time-row > span {
  color: var(--muted);
  text-align: center;
}

.planner-calendar-create-options-row {
  display: flex;
  align-items: center;
  gap: 18px;
  min-height: 26px;
  padding-left: 32px;
  color: var(--muted);
  font-size: 0.84rem;
}

.planner-calendar-create-check {
  display: inline-flex !important;
  align-items: center;
  gap: 8px !important;
  min-width: 0;
  color: var(--muted) !important;
  font-size: 0.84rem !important;
  font-weight: 750 !important;
}

.planner-calendar-create-check input {
  width: 16px !important;
  height: 16px !important;
  margin: 0;
  padding: 0 !important;
}

.planner-calendar-create-timezone {
  color: #93c5fd;
  font-weight: 750;
}

.planner-calendar-create-repeat-row {
  display: grid;
  grid-template-columns: 24px minmax(0, 220px);
  gap: 8px;
  align-items: center;
}

.planner-calendar-create-repeat-row > i {
  color: rgba(203, 213, 225, 0.82);
  text-align: center;
}

.planner-calendar-create-custom-recurrence {
  display: grid;
  gap: 12px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.72);
  padding: 12px;
}

.planner-calendar-create-custom-recurrence > b {
  color: var(--ink);
  font-size: 0.95rem;
}

.planner-calendar-create-custom-row {
  display: grid;
  grid-template-columns: auto 72px 116px;
  gap: 8px;
  align-items: center;
  color: var(--muted);
  font-size: 0.84rem;
}

.planner-calendar-create-custom-weekdays {
  display: grid;
  gap: 8px;
  color: var(--muted);
  font-size: 0.84rem;
}

.planner-calendar-create-custom-weekdays > div {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.planner-calendar-create-custom-weekdays button {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 999px;
  color: var(--muted);
  background: rgba(30, 41, 59, 0.82);
  font-weight: 850;
  cursor: pointer;
}

.planner-calendar-create-custom-weekdays button.active {
  color: #0f172a;
  background: #93c5fd;
}

.planner-calendar-create-custom-ends {
  display: grid;
  gap: 8px;
  color: var(--muted);
  font-size: 0.84rem;
}

.planner-calendar-create-custom-ends label {
  display: grid !important;
  grid-template-columns: 20px 76px minmax(0, 150px) auto;
  gap: 8px !important;
  align-items: center;
  color: var(--muted) !important;
  font-size: 0.84rem !important;
}

.planner-calendar-create-custom-ends input[type="radio"] {
  width: 18px !important;
  height: 18px !important;
  padding: 0 !important;
}

.planner-calendar-create-form label {
  min-width: 0;
  display: grid;
  gap: 5px;
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 850;
}

.planner-calendar-create-form input:not(.planner-calendar-create-title),
.planner-calendar-create-form select,
.planner-calendar-create-form textarea {
  min-width: 0;
  width: 100%;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(2, 6, 23, 0.62);
  padding: 0 9px;
  font: inherit;
}

.planner-calendar-create-form input:not(.planner-calendar-create-title),
.planner-calendar-create-form select {
  height: 32px;
}

.planner-calendar-create-form textarea {
  min-height: 70px;
  padding-top: 8px;
  resize: vertical;
}

.planner-calendar-create-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.planner-calendar-create-actions button,
.planner-calendar-create-actions a {
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 14px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 8px;
  color: var(--ink);
  background: rgba(15, 23, 42, 0.7);
  text-decoration: none;
  font-weight: 850;
  cursor: pointer;
}

.planner-calendar-create-actions .primary-button {
  color: #052e16;
  border-color: rgba(52, 211, 153, 0.54);
  background: #34d399;
}

.planner-calendar-action-summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.planner-calendar-action-summary span,
.planner-calendar-action-slot,
.planner-calendar-action-custom,
.planner-calendar-action-selected,
.planner-calendar-action-note,
.planner-calendar-action-draft,
.planner-calendar-cancel-confirm {
  min-width: 0;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
}

.planner-calendar-action-summary span {
  display: grid;
  gap: 3px;
  padding: 8px;
}

.planner-calendar-action-summary b,
.planner-calendar-action-draft > b,
.planner-calendar-action-slots > b,
.planner-calendar-action-warnings > b {
  color: var(--muted);
  font-size: 0.72rem;
}

.planner-calendar-action-summary small,
.planner-calendar-action-slot small,
.planner-calendar-action-draft small {
  color: var(--ink);
  font-size: 0.76rem;
}

.planner-calendar-action-slots {
  display: grid;
  gap: 8px;
}

.planner-calendar-action-selected {
  display: grid;
  gap: 7px;
  padding: 9px;
}

.planner-calendar-action-selected > b {
  color: var(--muted);
  font-size: 0.72rem;
}

.planner-calendar-action-selected span {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
}

.planner-calendar-action-selected em {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  color: #bfdbfe;
  background: rgba(37, 99, 235, 0.2);
  font-size: 0.68rem;
  font-style: normal;
  font-weight: 800;
}

.planner-calendar-action-selected small {
  color: var(--ink);
  font-size: 0.8rem;
  font-weight: 750;
}

.planner-calendar-action-selected.editable {
  gap: 9px;
}

.planner-calendar-action-proposal-row {
  display: grid;
  grid-template-columns: 24px minmax(128px, 1.25fr) minmax(86px, 0.8fr) auto minmax(86px, 0.8fr) 18px;
  gap: 7px;
  align-items: center;
}

.planner-calendar-action-proposal-row input {
  min-width: 0;
  height: 32px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(2, 6, 23, 0.62);
  padding: 0 8px;
}

.planner-calendar-action-proposal-row > span {
  display: inline;
  color: var(--muted);
  font-size: 0.76rem;
}

.planner-calendar-action-proposal-row i {
  color: #f87171;
  font-size: 0.82rem;
}

.planner-calendar-action-slot {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 8px;
  color: inherit;
  text-align: left;
}

button.planner-calendar-action-slot {
  width: 100%;
  cursor: pointer;
}

button.planner-calendar-action-slot:hover {
  border-color: rgba(96, 165, 250, 0.38);
  background: rgba(96, 165, 250, 0.08);
}

button.planner-calendar-action-slot.is-selected {
  border-color: rgba(96, 165, 250, 0.68);
  background: rgba(96, 165, 250, 0.13);
}

button.planner-calendar-action-slot:disabled,
.planner-calendar-action-custom button:disabled {
  cursor: wait;
  opacity: 0.72;
}

.planner-calendar-action-slot > span {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  color: #bfdbfe;
  background: rgba(37, 99, 235, 0.2);
  font-size: 0.72rem;
  font-weight: 800;
}

.planner-calendar-action-slot b {
  display: block;
  color: var(--ink);
  font-size: 0.84rem;
}

.planner-calendar-action-custom-toggle {
  min-width: 0;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid rgba(96, 165, 250, 0.28);
  border-radius: 8px;
  color: #bfdbfe;
  background: rgba(96, 165, 250, 0.08);
  font-size: 0.78rem;
  font-weight: 800;
}

.planner-calendar-action-custom {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  align-items: stretch;
  padding: 9px;
}

.planner-calendar-action-custom.planner-calendar-create-form {
  gap: 10px;
}

.planner-calendar-action-custom .planner-calendar-create-time-row {
  grid-template-columns: 24px minmax(150px, 1.3fr) minmax(96px, 0.8fr) auto minmax(96px, 0.8fr);
}

.planner-calendar-action-custom label {
  min-width: 0;
  display: grid;
  gap: 4px;
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 800;
}

.planner-calendar-action-custom input {
  min-width: 0;
  height: 32px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(2, 6, 23, 0.62);
  padding: 0 8px;
}

.planner-calendar-action-note {
  padding: 9px;
}

.planner-calendar-action-note label {
  display: grid;
  gap: 6px;
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 800;
}

.planner-calendar-action-note textarea {
  width: 100%;
  min-height: 74px;
  resize: vertical;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(2, 6, 23, 0.62);
  padding: 8px;
  font: inherit;
  font-size: 0.8rem;
}

.planner-calendar-action-custom button {
  height: 34px;
  padding: 0 12px;
  border: 1px solid rgba(52, 211, 153, 0.36);
  border-radius: 7px;
  color: #bbf7d0;
  background: rgba(5, 150, 105, 0.12);
  font-size: 0.76rem;
  font-weight: 850;
}

.planner-calendar-action-secondary-actions {
  display: flex;
  justify-content: flex-end;
}

.planner-calendar-action-danger-toggle {
  height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 1px solid rgba(248, 113, 113, 0.28);
  border-radius: 8px;
  color: #fecaca;
  background: rgba(127, 29, 29, 0.18);
  padding: 0 10px;
  font-size: 0.76rem;
  font-weight: 850;
}

.planner-calendar-action-danger-toggle:hover {
  border-color: rgba(248, 113, 113, 0.52);
  background: rgba(127, 29, 29, 0.28);
}

.planner-calendar-cancel-confirm {
  display: grid;
  gap: 10px;
  padding: 10px;
  border-color: rgba(248, 113, 113, 0.26);
  background: rgba(127, 29, 29, 0.12);
}

.planner-calendar-cancel-confirm > div,
.planner-calendar-cancel-confirm label {
  display: grid;
  gap: 5px;
}

.planner-calendar-cancel-confirm b,
.planner-calendar-cancel-confirm span {
  color: #fecaca;
  font-size: 0.8rem;
  font-weight: 850;
}

.planner-calendar-cancel-confirm small {
  color: rgba(226, 232, 240, 0.74);
  font-size: 0.74rem;
  line-height: 1.35;
}

.planner-calendar-cancel-confirm textarea {
  width: 100%;
  min-height: 74px;
  resize: vertical;
  border: 1px solid rgba(248, 113, 113, 0.24);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(2, 6, 23, 0.68);
  padding: 8px;
  font: inherit;
  font-size: 0.8rem;
}

.planner-calendar-action-confirm .primary-button.danger {
  border-color: rgba(248, 113, 113, 0.42);
  color: #fff1f2;
  background: rgba(220, 38, 38, 0.72);
}

.planner-calendar-action-confirm .primary-button.danger:hover {
  background: rgba(220, 38, 38, 0.9);
}

.planner-calendar-action-confirm {
  padding-top: 0;
}

.planner-calendar-email-review {
  display: grid;
  gap: 8px;
  padding: 9px;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
}

.planner-calendar-email-field {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.planner-calendar-email-field b,
.planner-calendar-email-body b {
  color: var(--muted);
  font-size: 0.72rem;
}

.planner-calendar-email-field span {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--ink);
  font-size: 0.8rem;
}

.planner-calendar-email-body {
  display: grid;
  gap: 6px;
}

.planner-calendar-email-body textarea {
  margin: 0;
  min-height: 148px;
  resize: vertical;
  white-space: pre-wrap;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(2, 6, 23, 0.46);
  padding: 9px;
  font: inherit;
  font-size: 0.8rem;
}

.planner-calendar-delete-confirm {
  display: grid;
  gap: 8px;
  padding: 10px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
}

.planner-calendar-delete-confirm b {
  color: var(--ink);
  font-size: 0.92rem;
}

.planner-calendar-delete-confirm p {
  margin: 0;
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.35;
}

.planner-calendar-email-review > small {
  color: var(--muted);
  font-size: 0.72rem;
}

.planner-calendar-action-draft {
  display: grid;
  gap: 5px;
  padding: 9px;
}

.planner-calendar-action-draft p {
  margin: 0;
  color: var(--ink);
  font-size: 0.82rem;
}

.planner-calendar-action-warnings {
  display: grid;
  gap: 5px;
  padding-top: 2px;
}

.planner-calendar-action-warnings span {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  color: rgba(148, 163, 184, 0.78);
  font-size: 0.72rem;
  line-height: 1.35;
}

.planner-calendar-action-warnings i {
  display: none;
}

.planner-artifact-title-link {
  min-width: 0;
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  color: var(--ink);
  text-decoration: none;
}

.planner-artifact-title-link:hover {
  color: var(--ink);
  text-decoration: none;
}

.planner-artifact-title-icon,
.planner-artifact-title-icon-link {
  width: 22px;
  height: 28px;
  display: grid;
  place-items: start center;
  padding-top: 6px;
  border-radius: 5px;
  color: rgba(226, 232, 240, 0.72);
  text-decoration: none;
}

.planner-artifact-title-icon-link:hover,
.planner-artifact-title-icon-link:focus-visible {
  color: rgba(226, 232, 240, 0.72);
  background: rgba(96, 165, 250, 0.12);
}

.planner-artifact-overlay-card header b,
.planner-artifact-overlay-card header small {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-artifact-overlay-card header small,
.planner-artifact-overlay-card p {
  color: var(--muted);
}

.planner-artifact-overlay-card header b {
  font-size: 1.15rem;
  line-height: 1.25;
}

.planner-artifact-overlay-card header small {
  margin-top: 2px;
  font-size: 0.82rem;
}

.planner-artifact-overlay-card p {
  margin: 0;
  line-height: 1.5;
}

.planner-artifact-header-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.planner-artifact-header-actions .planner-artifact-actions {
  position: relative;
  z-index: 20;
  justify-content: flex-end;
  overflow: visible;
}

.planner-artifact-header-actions .panel-icon {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  color: rgba(226, 232, 240, 0.72);
  background: transparent;
}

.planner-artifact-header-actions .panel-icon:hover {
  color: var(--ink);
  background: rgba(255, 255, 255, 0.07);
}

.planner-artifact-header-actions .panel-icon.danger {
  color: rgba(254, 202, 202, 0.86);
}

.planner-artifact-header-actions .panel-icon.danger:hover {
  color: #fff1f2;
  background: rgba(127, 29, 29, 0.28);
}

.planner-classification-selector {
  position: relative;
  z-index: 30;
  min-width: 98px;
}

.planner-classification-current {
  width: 100%;
  min-width: 0;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 7px;
  padding: 0 8px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 7px;
  color: var(--text);
  background: rgba(15, 23, 42, 0.72);
  font-size: 0.72rem;
  font-weight: 800;
}

.planner-classification-current i {
  color: rgba(125, 211, 252, 0.92);
}

.planner-classification-current span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-classification-menu {
  position: absolute;
  top: auto;
  bottom: calc(100% - 2px);
  right: 0;
  z-index: 700;
  width: 136px;
  max-height: 176px;
  overflow-y: auto;
  display: grid;
  gap: 2px;
  padding: 5px;
  border: 1px solid rgba(96, 165, 250, 0.42);
  border-radius: 8px;
  background: #0f1218;
  box-shadow: 0 18px 36px rgba(0, 0, 0, 0.38);
  opacity: 0;
  pointer-events: none;
  transform: translateY(2px) scale(0.96);
  transition: opacity 120ms ease, transform 120ms ease;
}

.planner-classification-selector:hover .planner-classification-menu,
.planner-classification-selector:focus-within .planner-classification-menu {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0) scale(1);
}

.planner-classification-menu button {
  height: 26px;
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  border: 0;
  border-radius: 5px;
  color: var(--muted);
  background: transparent;
  font-size: 0.72rem;
  font-weight: 800;
  text-align: left;
}

.planner-classification-menu button.active,
.planner-classification-menu button:hover {
  color: var(--text);
  background: rgba(96, 165, 250, 0.1);
}

.planner-classification-menu i {
  color: rgba(226, 232, 240, 0.68);
}

.planner-artifact-close {
  width: 34px !important;
  height: 34px !important;
  flex-basis: 34px !important;
  border: 2px solid rgba(125, 211, 252, 0.95);
  border-radius: 999px;
  color: var(--ink) !important;
}

.planner-artifact-overlay-details {
  display: grid;
  gap: 13px;
}

.planner-artifact-meeting-details {
  display: grid;
  gap: 10px;
}

.planner-artifact-video-details,
.planner-artifact-description {
  min-width: 0;
  display: grid;
  gap: 8px;
  padding: 10px;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.42);
}

.planner-artifact-video-details > b,
.planner-artifact-description > b {
  color: var(--muted);
  font-size: 0.72rem;
}

.planner-artifact-video-details a {
  min-width: 0;
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) 18px;
  gap: 8px;
  align-items: start;
  padding: 8px;
  border: 1px solid rgba(96, 165, 250, 0.2);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(96, 165, 250, 0.08);
  text-decoration: none;
}

.planner-artifact-video-details a:hover,
.planner-artifact-video-details a:focus-visible {
  border-color: rgba(96, 165, 250, 0.42);
  background: rgba(96, 165, 250, 0.13);
}

.planner-artifact-video-details a > i {
  color: #93c5fd;
  line-height: 1.3;
}

.planner-artifact-video-details a > span {
  min-width: 0;
  display: grid;
  gap: 2px;
  overflow-wrap: anywhere;
  font-size: 0.82rem;
  font-weight: 750;
}

.planner-artifact-video-details a small {
  color: var(--muted);
  font-size: 0.72rem;
}

.planner-artifact-description p {
  max-height: min(360px, 42vh);
  overflow-y: auto;
  color: var(--text);
  font-size: 0.82rem;
  line-height: 1.48;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  scrollbar-width: thin;
}

.planner-artifact-description a {
  color: #93c5fd;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.planner-artifact-description a:hover,
.planner-artifact-description a:focus-visible {
  color: #bfdbfe;
}

.planner-artifact-detail-row {
  min-width: 0;
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.planner-artifact-detail-row.organizer {
  padding: 7px;
  margin: -7px;
  border: 1px solid rgba(52, 211, 153, 0.24);
  border-radius: 8px;
  background: rgba(5, 150, 105, 0.08);
}

.planner-artifact-classification-row {
  grid-template-columns: 24px minmax(0, 1fr);
  align-items: start;
}

.planner-artifact-classification-control {
  display: flex;
  align-items: center;
  gap: 6px;
  justify-self: start;
  max-width: 190px;
}

.planner-artifact-classification-control .planner-classification-selector {
  min-width: 118px;
}

.planner-artifact-classification-control .panel-icon {
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  color: rgba(226, 232, 240, 0.72);
  background: rgba(15, 23, 42, 0.72);
}

.planner-artifact-classification-control .panel-icon:hover {
  color: var(--ink);
  background: rgba(96, 165, 250, 0.14);
}

.planner-artifact-detail-row > span {
  display: grid;
  place-items: center;
  width: 24px;
  min-height: 22px;
  color: rgba(226, 232, 240, 0.78);
}

.planner-artifact-detail-row.organizer > span {
  color: #6ee7b7;
}

.planner-artifact-classification-row > span {
  min-height: 28px;
}

.planner-artifact-detail-row b,
.planner-artifact-detail-row small {
  display: block;
  min-width: 0;
  overflow-wrap: anywhere;
}

.planner-artifact-detail-row b {
  color: var(--ink);
  font-size: 0.86rem;
  font-weight: 650;
}

.planner-artifact-detail-row small {
  margin-top: 2px;
  color: var(--muted);
  font-size: 0.74rem;
}

.planner-artifact-overlay-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
}

.planner-artifact-overlay-facts span {
  min-width: 0;
  display: grid;
  gap: 3px;
  padding: 8px;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
}

.planner-artifact-overlay-facts b {
  color: var(--muted);
  font-size: 0.72rem;
}

.planner-artifact-overlay-facts small {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--ink);
}

.planner-artifact-source-link {
  justify-self: start;
  text-decoration: none;
}

.planner-artifact-split {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(180px, 0.92fr) minmax(0, 1fr);
  gap: 10px;
}

.planner-artifact-row {
  min-width: 0;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: rgba(9, 10, 12, 0.24);
  text-align: left;
  cursor: pointer;
}

.planner-artifact-row.selected,
.planner-artifact-row:hover {
  border-color: rgba(61, 220, 151, 0.34);
  background: rgba(61, 220, 151, 0.07);
}

.planner-artifact-row > span {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(255, 255, 255, 0.03);
}

.planner-artifact-row div,
.planner-artifact-detail {
  min-width: 0;
}

.planner-artifact-row b,
.planner-artifact-row small {
  min-width: 0;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-artifact-row small {
  color: var(--muted);
}

.planner-artifact-detail {
  display: grid;
  align-content: start;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.planner-artifact-detail h3 {
  margin: 0;
  font-size: 0.95rem;
  line-height: 1.25;
}

.planner-artifact-detail p,
.planner-artifact-detail ul {
  margin: 0;
  color: var(--muted);
  font-size: 0.8rem;
  line-height: 1.45;
}

.planner-artifact-detail ul {
  padding-left: 18px;
}

.planner-artifact-provenance span,
.planner-action-strip span {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 7px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 999px;
  color: var(--quiet);
  background: rgba(255, 255, 255, 0.035);
  font-size: 0.68rem;
  font-weight: 750;
}

.planner-action-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.planner-artifact-source-metadata {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 6px;
}

.planner-artifact-source-metadata span,
.planner-artifact-thread {
  min-width: 0;
  display: grid;
  gap: 2px;
  padding: 7px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.42);
}

.planner-artifact-source-metadata b {
  color: var(--quiet);
  font-size: 0.66rem;
}

.planner-artifact-source-metadata small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text);
  font-size: 0.72rem;
}

.planner-artifact-thread {
  grid-column: 1 / -1;
}

.planner-artifact-actions {
  justify-content: flex-start;
}

.planner-chat-shell {
  grid-template-rows: auto minmax(0, 1fr) auto;
  align-content: stretch;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.planner-chat-status-slot {
  min-height: 0;
  height: 0;
  overflow: hidden;
}

.user-dashboard-menu-form.planner-chat-filters {
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 12px;
  row-gap: 10px;
}

.user-dashboard-menu-form.planner-chat-filters select,
.user-dashboard-menu-form.planner-chat-filters input {
  min-width: 0;
}

.planner-chat-transcript {
  min-height: 0;
  overflow: auto;
  display: grid;
  align-content: start;
  gap: 10px;
  padding-right: 2px;
}

.planner-chat-message {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  align-items: start;
  padding: 0;
  border: 0;
  background: transparent;
}

.planner-chat-message.user {
  width: 75%;
  justify-self: end;
  margin-left: 25%;
}

.planner-chat-message.user > div {
  padding: 9px 10px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: var(--radius);
  background: rgba(20, 24, 32, 0.78);
}

.planner-chat-message.assistant {
  padding: 2px 0 4px;
}

.planner-chat-message.assistant.pending {
  color: var(--muted);
}

.planner-chat-message div,
.planner-chat-message p {
  min-width: 0;
}

.planner-chat-message p {
  margin: 0;
  color: var(--ink);
  font-size: 0.8rem;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.planner-chat-markdown {
  min-width: 0;
  color: var(--ink);
  font-size: 0.82rem;
  line-height: 1.52;
  overflow-wrap: anywhere;
}

.planner-chat-pending {
  color: var(--muted);
}

.planner-chat-markdown p,
.planner-chat-markdown ul,
.planner-chat-markdown ol {
  margin: 0 0 8px;
}

.planner-chat-markdown p:last-child,
.planner-chat-markdown ul:last-child,
.planner-chat-markdown ol:last-child {
  margin-bottom: 0;
}

.planner-chat-markdown ul,
.planner-chat-markdown ol {
  padding-left: 18px;
}

.planner-chat-markdown code {
  padding: 1px 4px;
  border-radius: 4px;
  color: var(--ink);
  background: rgba(255, 255, 255, 0.08);
}

.planner-chat-markdown a {
  color: var(--accent);
  text-decoration: none;
}

.planner-chat-markdown a:hover {
  text-decoration: underline;
}

.planner-chat-citations {
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.planner-chat-citations button {
  min-width: 0;
  max-width: 100%;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 7px;
  border: 1px solid rgba(var(--accent-rgb), 0.24);
  border-radius: 999px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.07);
  font-size: 0.68rem;
  font-weight: 750;
  cursor: pointer;
}

.planner-chat-citations span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-chat-composer {
  min-width: 0;
  display: grid;
  gap: 8px;
  align-items: stretch;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: rgba(20, 24, 32, 0.96);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.18);
}

.planner-chat-composer textarea {
  min-width: 0;
  min-height: 58px;
  height: auto;
  max-height: 180px;
  resize: none;
  padding: 0;
  border: 0;
  border-radius: 0;
  color: var(--ink);
  background: transparent;
  font-size: 0.93rem;
  line-height: 1.45;
  outline: none;
}

.planner-chat-composer textarea::placeholder {
  color: var(--quiet);
  font-size: 0.86rem;
}

.planner-chat-composer-bar {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 30px;
}

.planner-chat-runtime-controls {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 0;
  opacity: 0;
  overflow: hidden;
  pointer-events: none;
  transition: max-width 0.16s ease, opacity 0.12s ease;
}

.planner-chat-composer:hover .planner-chat-runtime-controls,
.planner-chat-composer:focus-within .planner-chat-runtime-controls {
  max-width: 390px;
  opacity: 1;
  pointer-events: auto;
}

.planner-chat-runtime-spacer {
  flex: 1 1 18px;
  min-width: 6px;
}

.planner-chat-composer-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
}

.planner-chat-context-button {
  flex: 0 0 auto;
}

.planner-chat-composer .coordinator-permission-control {
  flex: 0 0 auto;
  margin-left: 4px;
  margin-right: 0;
}

.planner-chat-composer .coordinator-permission-select {
  width: 128px;
}

.planner-chat-composer .coordinator-provider-select {
  width: 76px;
}

.planner-chat-composer .coordinator-model-select {
  width: 122px;
}

.planner-chat-composer .mic-button {
  flex: 0 0 auto;
}

.planner-chat-composer .mic-button.recording {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.12);
}

.planner-chat-composer .send-button {
  flex: 0 0 auto;
}

@media (max-width: 1180px) {
  .planner-artifact-split {
    grid-template-columns: minmax(0, 1fr);
  }

  .planner-task-list article,
  .user-dashboard-menu-form.planner-task-filters,
  .user-dashboard-menu-form.planner-chat-filters {
    grid-template-columns: minmax(0, 1fr);
  }

  .planner-chat-composer:hover .planner-chat-runtime-controls,
  .planner-chat-composer:focus-within .planner-chat-runtime-controls {
    max-width: 100%;
  }
}

@media (max-width: 900px) {
  .user-dashboard-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .user-dashboard-actions {
    justify-content: flex-start;
  }

  .user-dashboard-title-group input {
    width: min(76vw, 440px);
  }

  .user-dashboard-component-settings {
    grid-template-columns: minmax(0, 1fr);
  }
}
`;

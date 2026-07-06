export const SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CSS = `
.user-dashboard-calendar-shell {
  height: 100%;
  min-height: 0;
  min-width: 0;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  align-content: stretch;
  gap: 8px;
  overflow: hidden;
}

.user-dashboard-calendar-shell header {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.user-dashboard-calendar-shell header div {
  min-width: 0;
  display: grid;
  gap: 3px;
}

.user-dashboard-calendar-shell header small {
  min-width: 0;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-toolbar {
  min-width: 0;
  width: 100%;
}

.user-dashboard-calendar-heading {
  min-width: 0;
  width: 100%;
  display: grid;
  gap: 3px;
}

.user-dashboard-calendar-navline {
  min-width: 0;
  width: 100%;
  display: grid !important;
  grid-template-columns: minmax(76px, 1fr) auto;
  align-items: center;
  gap: 8px;
}

.user-dashboard-calendar-navline b {
  min-width: 0;
  justify-self: start;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-controls {
  flex: 0 0 auto;
  justify-self: end;
  display: grid !important;
  grid-template-columns: minmax(82px, 96px) 24px 24px minmax(82px, 96px);
  align-items: center;
  gap: 3px;
}

.user-dashboard-calendar-controls .quiet-button,
.planner-schedule-controls .quiet-button {
  width: 100%;
  height: 26px;
  min-height: 26px;
  padding: 0 8px;
  border-color: #60a5fa;
  border-radius: var(--radius);
  color: #93c5fd;
  background: rgba(96, 165, 250, 0.08);
  font-size: 0.7rem;
  white-space: nowrap;
}

.user-dashboard-calendar-controls .panel-icon,
.planner-schedule-controls .panel-icon {
  width: 24px;
  height: 24px;
  min-height: 24px;
  border-color: transparent;
  background: transparent;
  color: var(--muted);
  font-size: 0.7rem;
}

.user-dashboard-calendar-status {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(9, 10, 12, 0.18);
}

.user-dashboard-calendar-status.planner-source-health-notice {
  flex-wrap: wrap;
}

.user-dashboard-calendar-status.planner-source-health-notice span {
  flex: 1 1 220px;
}

.user-dashboard-calendar-status.planner-source-health-notice .settings-secondary-button {
  min-height: 30px;
  padding: 0 10px;
}

.user-dashboard-calendar-status.warning {
  color: var(--warning);
}

.user-dashboard-calendar-status.success {
  color: #6ee7b7;
  border-color: rgba(52, 211, 153, 0.24);
  background: rgba(5, 150, 105, 0.08);
}

.user-dashboard-calendar-status-slot {
  min-height: 0;
  height: 0;
  overflow: hidden;
}

.user-dashboard-calendar-table {
  min-height: 0;
  height: 100%;
  align-self: stretch;
  display: grid;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 0;
  background: rgba(9, 10, 12, 0.18);
}

.user-dashboard-calendar-table.week {
  grid-template-rows: auto auto minmax(0, 1fr);
}

.user-dashboard-calendar-table.month {
  grid-template-rows: auto minmax(0, 1fr);
}

.user-dashboard-calendar-table-row {
  min-width: 0;
  display: grid;
  grid-template-columns: 42px repeat(var(--calendar-visible-days, 7), minmax(44px, 1fr));
}

.user-dashboard-calendar-week-head,
.user-dashboard-calendar-all-day-row {
  background: rgb(15, 18, 24);
  border-bottom: 1px solid var(--line);
}

.user-dashboard-calendar-day-head,
.user-dashboard-calendar-all-day-row > div,
.user-dashboard-calendar-hour-cell {
  min-width: 0;
  border-left: 1px solid rgba(148, 163, 184, 0.13);
}

.user-dashboard-calendar-day-head {
  min-height: 38px;
  display: grid;
  place-items: center;
  padding: 4px 3px;
}

.user-dashboard-calendar-day-head span {
  min-width: 0;
  display: grid;
  justify-items: center;
  gap: 1px;
}

.user-dashboard-calendar-day-head em {
  max-width: 100%;
  color: var(--muted);
  font-size: 0.58rem;
  font-style: normal;
  font-weight: 760;
  letter-spacing: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-day-head b {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 0.72rem;
}

.user-dashboard-calendar-day-head.today b,
.user-dashboard-calendar-month-grid article.today > b {
  border-color: #60a5fa;
  box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.16);
}

.user-dashboard-calendar-all-day-row > span,
.user-dashboard-calendar-hour-row > time {
  min-width: 0;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 6px 5px 0 0;
  color: var(--quiet);
  font-size: 0.58rem;
  font-weight: 700;
  white-space: nowrap;
}

.user-dashboard-calendar-all-day-row > div {
  min-height: 34px;
  display: grid;
  align-content: start;
  gap: 3px;
  padding: 4px;
}

.user-dashboard-calendar-time-scroll {
  --calendar-hour-height: 56px;
  position: relative;
  min-height: 0;
  height: 100%;
  overflow: auto;
  scrollbar-width: none;
}

.user-dashboard-calendar-time-scroll::-webkit-scrollbar {
  width: 0;
  height: 0;
}

.user-dashboard-calendar-week-timed-grid {
  min-height: calc(var(--calendar-scale-hours, 24) * var(--calendar-hour-height));
  display: grid;
  grid-template-columns: 42px repeat(var(--calendar-visible-days, 7), minmax(44px, 1fr));
}

.user-dashboard-calendar-time-labels,
.user-dashboard-calendar-day-lane,
.planner-schedule-day-lane {
  position: relative;
  min-height: calc(var(--calendar-scale-hours, 24) * var(--calendar-hour-height));
}

.user-dashboard-calendar-time-labels {
  color: var(--quiet);
  font-size: 0.58rem;
  font-weight: 700;
}

.user-dashboard-calendar-time-labels time {
  position: absolute;
  top: var(--calendar-hour-top);
  right: 5px;
  transform: translateY(-1px);
  white-space: nowrap;
}

.user-dashboard-calendar-day-lane,
.planner-schedule-day-lane {
  min-width: 0;
  border-left: 1px solid rgba(148, 163, 184, 0.13);
  cursor: default;
  background-image: repeating-linear-gradient(
    to bottom,
    rgba(148, 163, 184, 0.12) 0,
    rgba(148, 163, 184, 0.12) 1px,
    transparent 1px,
    transparent var(--calendar-hour-height)
  );
}

.user-dashboard-calendar-work-hours {
  position: absolute;
  z-index: 0;
  top: var(--work-start);
  left: 0;
  right: 0;
  height: var(--work-height);
  background: rgba(96, 165, 250, 0.045);
  border-top: 1px solid rgba(96, 165, 250, 0.13);
  border-bottom: 1px solid rgba(96, 165, 250, 0.13);
  pointer-events: none;
}

.user-dashboard-calendar-timed-event {
  position: absolute;
  top: var(--event-top);
  left: max(2px, var(--event-left));
  width: calc(var(--event-width) - 3px);
  cursor: pointer;
  min-width: 0;
  height: max(18px, var(--event-height));
  z-index: var(--event-z);
  display: grid;
  align-content: start;
  gap: 2px;
  padding: 3px 5px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 5px;
  color: var(--ink);
  background: rgba(31, 41, 55, 0.88);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  font-family: inherit;
  font-size: 0.58rem;
  font-weight: 760;
  text-align: left;
  overflow: hidden;
}

.user-dashboard-calendar-timed-event.calendar-create-draft {
  cursor: grab;
  border-color: rgba(96, 165, 250, 0.72);
  background: rgba(37, 99, 235, 0.86);
  box-shadow: 0 8px 20px rgba(37, 99, 235, 0.28);
}

.user-dashboard-calendar-timed-event.calendar-create-draft:active,
.user-dashboard-calendar-timed-event.calendar-create-draft.dragging {
  cursor: grabbing;
}

.user-dashboard-calendar-timed-event b,
.user-dashboard-calendar-timed-event small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-timed-event b {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: inherit;
  font-weight: 800;
  line-height: 1.15;
}

.user-dashboard-calendar-timed-event b span:last-child,
.planner-schedule-day-events article b span:last-child,
.planner-schedule-event-title span:last-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-timed-event small {
  color: currentColor;
  opacity: 0.72;
  font-size: 0.58rem;
}

.user-dashboard-calendar-timed-event.past {
  opacity: 0.5;
}

.user-dashboard-calendar-timed-event.current {
  box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.22), 0 6px 14px rgba(0, 0, 0, 0.22);
}

.user-dashboard-calendar-hour-row {
  min-height: 42px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.09);
}

.user-dashboard-calendar-hour-row:last-child {
  border-bottom: 0;
}

.user-dashboard-calendar-hour-cell {
  position: relative;
  min-height: 42px;
  display: grid;
  align-content: start;
  gap: 3px;
  padding: 3px;
}

.user-dashboard-calendar-month-head,
.user-dashboard-calendar-month-grid {
  display: grid;
  grid-template-columns: repeat(var(--calendar-visible-days, 7), minmax(34px, 1fr));
}

.user-dashboard-calendar-month-head {
  position: sticky;
  top: 0;
  z-index: 1;
  border-bottom: 1px solid var(--line);
  background: rgb(15, 18, 24);
}

.user-dashboard-calendar-month-head span {
  min-width: 0;
  padding: 5px 3px;
  color: var(--muted);
  font-size: 0.58rem;
  font-weight: 780;
  text-align: center;
  letter-spacing: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-month-grid {
  min-height: 0;
  height: 100%;
  grid-template-rows: repeat(var(--calendar-month-weeks, 6), minmax(0, 1fr));
  grid-auto-rows: minmax(0, 1fr);
  align-content: stretch;
  overflow: auto;
}

.user-dashboard-calendar-month-grid article {
  min-width: 0;
  min-height: 0;
  display: grid;
  align-content: start;
  gap: 3px;
  padding: 5px;
  overflow: hidden;
  border-right: 1px solid rgba(148, 163, 184, 0.1);
  border-bottom: 1px solid rgba(148, 163, 184, 0.1);
}

.user-dashboard-calendar-month-grid article.outside {
  color: var(--quiet);
  background: rgba(255, 255, 255, 0.015);
}

.user-dashboard-calendar-month-grid article > b {
  width: 21px;
  height: 21px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 0.7rem;
}

.user-dashboard-calendar-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

.user-dashboard-calendar-shell.day .user-dashboard-calendar-grid,
.user-dashboard-calendar-shell.cards .user-dashboard-calendar-grid {
  grid-template-columns: minmax(0, 1fr);
}

.user-dashboard-calendar-shell.month .user-dashboard-calendar-grid {
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.user-dashboard-calendar-grid article {
  min-width: 0;
  min-height: 86px;
  display: grid;
  align-content: start;
  gap: 5px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.user-dashboard-calendar-grid b,
.user-dashboard-calendar-grid small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-grid small {
  color: var(--muted);
}

.user-dashboard-calendar-grid.month article {
  min-height: 72px;
  padding: 7px;
}

.user-dashboard-calendar-event-list {
  display: grid;
  gap: 8px;
}

.user-dashboard-calendar-event-card {
  min-width: 0;
  display: grid;
  gap: 4px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.24);
}

.user-dashboard-calendar-event-card span,
.user-dashboard-calendar-event-card small {
  min-width: 0;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-event-card b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-calendar-event-card button {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border: 0;
  padding: 0;
  color: var(--ink);
  background: transparent;
  font: inherit;
  font-weight: 800;
  text-align: left;
}

.user-dashboard-calendar-event-card button:hover,
.user-dashboard-calendar-event-card button:focus-visible {
  color: var(--accent);
}

.user-dashboard-calendar-event-pill {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 2px 5px;
  border-radius: 5px;
  color: var(--text);
  background: rgba(255, 255, 255, 0.06);
  font-family: inherit;
  font-size: 0.58rem;
  font-weight: 760;
  line-height: 1.15;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border: 0;
  text-align: left;
}

button.user-dashboard-calendar-event-pill {
  cursor: pointer;
}

button.user-dashboard-calendar-event-pill:hover,
button.user-dashboard-calendar-event-pill:focus-visible {
  color: var(--accent);
  box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.34);
}

.user-dashboard-calendar-event-pill > span:last-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.user-dashboard-calendar-account-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  display: inline-block;
  border-radius: 999px;
  background: var(--account-color, #60a5fa);
  box-shadow: 0 0 0 1px rgba(15, 18, 24, 0.86), 0 0 0 2px color-mix(in srgb, var(--account-color, #60a5fa) 42%, transparent);
}

.user-dashboard-calendar-event-pill.multi-day {
  border-radius: 0;
}

.user-dashboard-calendar-event-pill.span-start {
  border-radius: 5px 0 0 5px;
}

.user-dashboard-calendar-event-pill.span-end {
  border-radius: 0 5px 5px 0;
}

.user-dashboard-calendar-now-line {
  position: absolute;
  z-index: 1200;
  top: var(--calendar-now-top);
  left: 0;
  right: 0;
  height: 1px;
  border-top: 1px solid #60a5fa;
  pointer-events: none;
}

.user-dashboard-calendar-event-pill em {
  margin-right: 5px;
  color: var(--muted);
  font-style: normal;
}

.user-dashboard-calendar-event-pill.calendar-meeting,
.user-dashboard-calendar-timed-event.calendar-meeting {
  color: var(--accent);
  border: 1px solid rgba(61, 220, 151, 0.3);
  background: rgba(61, 220, 151, 0.08);
}

.user-dashboard-calendar-event-pill.calendar-appointment,
.user-dashboard-calendar-timed-event.calendar-appointment {
  color: #93c5fd;
  border: 1px solid rgba(147, 197, 253, 0.3);
  background: rgba(59, 130, 246, 0.08);
}

.user-dashboard-calendar-event-pill.calendar-event,
.user-dashboard-calendar-timed-event.calendar-event {
  color: #c4b5fd;
  border: 1px solid rgba(196, 181, 253, 0.3);
  background: rgba(124, 58, 237, 0.08);
}

.user-dashboard-calendar-event-pill.calendar-birthday,
.user-dashboard-calendar-timed-event.calendar-birthday {
  color: #f9a8d4;
  border: 1px solid rgba(249, 168, 212, 0.32);
  background: rgba(236, 72, 153, 0.08);
}

.user-dashboard-calendar-event-pill.calendar-holiday,
.user-dashboard-calendar-timed-event.calendar-holiday {
  color: #67e8f9;
  border: 1px solid rgba(103, 232, 249, 0.28);
  background: rgba(8, 145, 178, 0.08);
}

.user-dashboard-calendar-event-pill.calendar-time-off,
.user-dashboard-calendar-timed-event.calendar-time-off {
  color: #93c5fd;
  border: 1px solid rgba(147, 197, 253, 0.3);
  background: rgba(59, 130, 246, 0.08);
}

.user-dashboard-calendar-event-pill.calendar-conflict,
.user-dashboard-calendar-timed-event.calendar-conflict {
  color: var(--warning);
  border: 1px solid rgba(245, 158, 11, 0.36);
  background: rgba(245, 158, 11, 0.1);
}

.user-dashboard-calendar-tooltip {
  position: fixed;
  z-index: 50000;
  max-width: min(320px, calc(100vw - 24px));
  padding: 4px 7px;
  border: 1px solid rgba(96, 165, 250, 0.42);
  border-radius: 6px;
  color: var(--ink);
  background: rgba(15, 18, 24, 0.98);
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.42);
  font-size: 0.68rem;
  line-height: 1.18;
  white-space: pre-line;
  pointer-events: none;
  opacity: 0;
  transform: translateY(2px);
  transition: opacity 70ms ease, transform 70ms ease;
}

.user-dashboard-calendar-tooltip.visible {
  opacity: 1;
  transform: translateY(0);
}

.user-dashboard-calendar-event-pill.calendar-task,
.user-dashboard-calendar-timed-event.calendar-task {
  color: #fef3c7;
  border: 1px solid rgba(250, 204, 21, 0.46);
  background: rgba(161, 98, 7, 0.3);
}

.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task {
  height: max(24px, var(--event-height));
  display: flex;
  align-items: center;
  position: absolute;
  color: #020617;
  border-color: rgba(253, 224, 71, 0.9);
  background: rgba(253, 224, 71, 0.74);
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.22);
  padding: 2px 7px;
}

.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task:hover,
.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task:focus-visible {
  z-index: 5000 !important;
  opacity: 1;
  background: #fde047;
  padding-right: 58px;
}

.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task b,
.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task b span,
.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task small {
  color: #020617;
}

.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task b {
  min-width: 0;
  width: 100%;
  font-size: 0.75rem;
  font-weight: 850;
  line-height: 1.15;
}

.planner-schedule-task-priority-dot {
  width: 7px;
  height: 7px;
  min-width: 7px;
  border-radius: 999px;
  background: #f59e0b;
  box-shadow: 0 0 0 1px rgba(2, 6, 23, 0.22);
}

.planner-schedule-task-priority-dot.priority-high {
  background: #ef4444;
}

.planner-schedule-task-priority-dot.priority-medium {
  background: #f59e0b;
}

.planner-schedule-task-priority-dot.priority-low {
  background: #3b82f6;
}

.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task .user-dashboard-calendar-account-dot {
  display: none;
}

.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task small {
  display: none;
}

.planner-schedule-task-hover-actions {
  position: absolute;
  top: 3px;
  right: 2px;
  display: flex;
  gap: 1px;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-1px);
  transition: opacity 80ms ease, transform 80ms ease;
}

.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task:hover .planner-schedule-task-hover-actions,
.planner-schedule-day-lane .user-dashboard-calendar-timed-event.planner-task:focus-visible .planner-schedule-task-hover-actions {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}

.planner-schedule-task-hover-actions .panel-icon {
  width: 16px;
  height: 18px;
  min-width: 16px;
  min-height: 18px;
  padding: 0;
  border: 0;
  border-radius: 0;
  color: #64748b;
  background: transparent;
  box-shadow: none;
  font-size: 0.68rem;
  line-height: 1;
}

.planner-schedule-task-hover-actions .panel-icon:hover {
  border: 0;
  color: #475569;
  background: transparent;
}

.planner-schedule-task-hover-actions .panel-icon:disabled {
  cursor: not-allowed;
  border: 0;
  color: rgba(100, 116, 139, 0.38);
  background: transparent;
}

.user-dashboard-calendar-event-pill.planner-overlay,
.user-dashboard-calendar-event-card.planner-overlay {
  border: 1px solid rgba(61, 220, 151, 0.22);
  background: rgba(61, 220, 151, 0.08);
}

.user-dashboard-calendar-event-pill.planner-time-off,
.user-dashboard-calendar-event-card.planner-time-off {
  border-color: rgba(147, 197, 253, 0.3);
  background: rgba(59, 130, 246, 0.1);
}

.user-dashboard-calendar-event-pill.planner-conflict,
.user-dashboard-calendar-event-card.planner-conflict {
  border-color: rgba(245, 158, 11, 0.36);
  background: rgba(245, 158, 11, 0.1);
}

.user-dashboard-calendar-event-pill.planner-task,
.user-dashboard-calendar-event-card.planner-task {
  border-color: rgba(250, 204, 21, 0.46);
  background: rgba(161, 98, 7, 0.18);
}

.user-dashboard-planner-shell {
  min-height: 100%;
  display: grid;
  align-content: start;
  gap: 10px;
}

.planner-schedule-shell {
  height: 100%;
  min-height: 0;
  grid-template-rows: auto auto minmax(0, 1fr);
  align-content: stretch;
  overflow: hidden;
}

.user-dashboard-planner-toolbar {
  min-width: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.user-dashboard-planner-toolbar div {
  min-width: 0;
  display: grid;
  gap: 3px;
}

.user-dashboard-planner-toolbar b,
.user-dashboard-planner-toolbar small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-dashboard-planner-toolbar small {
  color: var(--muted);
}

.planner-state-chip {
  max-width: 132px;
  min-height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 8px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 999px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.04);
  font-size: 0.7rem;
  font-style: normal;
  font-weight: 750;
  white-space: nowrap;
}

.planner-state-chip.connected,
.planner-state-chip.meeting {
  color: var(--accent);
  border-color: rgba(61, 220, 151, 0.3);
  background: rgba(61, 220, 151, 0.08);
}

.planner-state-chip.task {
  color: #c4b5fd;
  border-color: rgba(167, 139, 250, 0.34);
  background: rgba(124, 58, 237, 0.1);
}

.planner-state-chip.appointment {
  color: #93c5fd;
  border-color: rgba(147, 197, 253, 0.3);
  background: rgba(59, 130, 246, 0.08);
}

.planner-state-chip.event {
  color: #c4b5fd;
  border-color: rgba(196, 181, 253, 0.3);
  background: rgba(124, 58, 237, 0.08);
}

.planner-state-chip.birthday {
  color: #f9a8d4;
  border-color: rgba(249, 168, 212, 0.32);
  background: rgba(236, 72, 153, 0.08);
}

.planner-state-chip.holiday {
  color: #67e8f9;
  border-color: rgba(103, 232, 249, 0.28);
  background: rgba(8, 145, 178, 0.08);
}

.planner-state-chip.warning,
.planner-state-chip.high {
  color: var(--warning);
  border-color: rgba(245, 158, 11, 0.34);
  background: rgba(245, 158, 11, 0.08);
}

.planner-state-chip.vacation,
.planner-state-chip.time-off,
.planner-state-chip.medium {
  color: #93c5fd;
  border-color: rgba(147, 197, 253, 0.3);
  background: rgba(59, 130, 246, 0.08);
}

.planner-schedule-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: stretch;
  gap: 8px;
}

.planner-schedule-summary {
  min-width: 0;
  display: grid;
  gap: 2px;
}

.planner-schedule-navline {
  min-width: 0;
  display: flex !important;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.planner-schedule-navline b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-schedule-controls {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: minmax(82px, 96px) 24px 24px minmax(82px, 96px);
  align-items: center;
  gap: 3px;
}

.user-dashboard-calendar-controls select,
.planner-schedule-controls select {
  width: 100%;
  min-width: 0;
  max-width: none;
  height: 26px;
  min-height: 26px;
  padding: 3px 22px 3px 7px;
  border-radius: var(--radius);
  font-size: 0.72rem;
}

.planner-schedule-timeline {
  min-height: 0;
  overflow: auto;
  scrollbar-width: none;
  display: grid;
  align-content: start;
  gap: 0;
  border-top: 0;
}

.planner-schedule-timeline::-webkit-scrollbar {
  width: 0;
  height: 0;
}

.planner-schedule-day {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  padding: 0 0 14px;
  border-bottom: 1px solid var(--line);
}

.planner-schedule-day header {
  position: sticky;
  top: 0;
  z-index: 1400;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 0 10px;
  color: var(--muted);
  background: #0f1218;
  box-shadow: 0 1px 0 var(--line), 0 12px 18px rgba(9, 10, 12, 0.88);
  isolation: isolate;
}

.planner-schedule-day header b {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 999px;
  color: var(--text);
  font-size: 1rem;
}

.planner-schedule-day.today header b {
  border-color: #60a5fa;
  box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.16);
}

.planner-schedule-day header span {
  font-size: 0.66rem;
  font-weight: 750;
  letter-spacing: 0;
  white-space: nowrap;
}

.planner-schedule-day-events {
  min-width: 0;
  display: grid;
  align-content: start;
  gap: 8px;
}

.planner-schedule-time-grid {
  --calendar-hour-height: 48px;
  min-height: calc(var(--calendar-scale-hours, 24) * var(--calendar-hour-height));
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  border: 0;
  border-radius: 0;
  overflow: hidden;
}

.planner-schedule-all-day {
  display: grid;
  gap: 6px;
}

.planner-schedule-day-events article {
  min-width: 0;
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) minmax(76px, auto);
  gap: 10px;
  align-items: center;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgba(9, 10, 12, 0.22);
}

.planner-schedule-day-events article > span {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: var(--radius);
  color: var(--muted);
  background: rgba(255, 255, 255, 0.035);
}

.planner-schedule-day-events article div {
  min-width: 0;
  display: grid;
  gap: 3px;
}

.planner-schedule-day-events article b,
.planner-schedule-day-events article small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planner-schedule-day-events article b {
  display: flex;
  align-items: center;
  gap: 6px;
}

.planner-schedule-event-title {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  border: 0;
  padding: 0;
  color: var(--ink);
  background: transparent;
  font: inherit;
  font-weight: 800;
  text-align: left;
}

.planner-schedule-event-title:hover,
.planner-schedule-event-title:focus-visible {
  color: var(--accent);
}

.planner-schedule-day-events article small {
  color: var(--muted);
}

.planner-schedule-day-events article.past {
  opacity: 0.52;
}

.planner-schedule-day-events article.current {
  border-color: rgba(61, 220, 151, 0.28);
  background: rgba(61, 220, 151, 0.055);
}

.planner-schedule-now-line {
  position: relative;
  min-height: 1px;
  display: flex;
  align-items: center;
  color: #60a5fa;
}

.planner-schedule-now-line::after {
  content: "";
  flex: 1;
  height: 1px;
  background: currentColor;
}

.planner-schedule-now-line.timed {
  position: absolute;
  top: var(--schedule-now-top);
  left: 0;
  right: 0;
  z-index: 1200;
  min-height: 0;
  transform: translateY(-50%);
  pointer-events: none;
}

.planner-schedule-open {
  min-width: 0;
  padding: 9px 10px;
  color: var(--muted);
  border: 1px dashed rgba(148, 163, 184, 0.2);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.025);
  font-size: 0.78rem;
}

@media (max-width: 720px) {
  .planner-schedule-day {
    grid-template-columns: minmax(0, 1fr);
  }

  .planner-schedule-day-events article {
    grid-template-columns: 28px minmax(0, 1fr);
  }

  .planner-schedule-day-events article .planner-state-chip {
    justify-self: start;
    grid-column: 2;
  }
}
`;

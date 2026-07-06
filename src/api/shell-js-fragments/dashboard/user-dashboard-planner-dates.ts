export const SHELL_USER_DASHBOARD_PLANNER_DATES_JS = `
function userDashboardPlannerDateControlHtml(dataAttribute, value, label) {
  const isoValue = userDashboardPlannerDateInputValue(value || "");
  return "<span class='planner-date-compact'>" +
    "<input type='text' " + dataAttribute + " value='" + escapeAttr(userDashboardPlannerCompactDateInputValue(isoValue)) + "' placeholder='mm/dd' inputmode='numeric' autocomplete='off' aria-label='" + escapeAttr(label || "Task date") + "'>" +
    "<button class='panel-icon planner-date-picker-button' type='button' data-dashboard-planner-date-picker-button aria-label='Choose " + escapeAttr(label || "task date") + "' title='Choose date'><i class='fa-regular fa-calendar' aria-hidden='true'></i></button>" +
    "<input class='planner-date-native' type='date' data-dashboard-planner-date-picker-native value='" + escapeAttr(isoValue) + "' tabindex='-1' aria-hidden='true'>" +
  "</span>";
}

function userDashboardPlannerDateInputValue(value) {
  return typeof value === "string" && value.length >= 10 ? value.slice(0, 10) : "";
}

function userDashboardPlannerCompactDateInputValue(value) {
  if (typeof value !== "string" || value.length < 10) {
    return "";
  }
  return value.slice(5, 7) + "/" + value.slice(8, 10);
}

function normalizeUserDashboardPlannerDateInput(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return null;
  }
  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)) {
    return raw;
  }
  const match = raw.match(/^(\\d{1,2})\\s*\\/\\s*(\\d{1,2})$/);
  if (!match) {
    return raw;
  }
  const month = Math.max(1, Math.min(12, Number(match[1])));
  const day = Math.max(1, Math.min(31, Number(match[2])));
  return String(new Date().getFullYear()) + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function syncPlannerDashboardDatePicker(input) {
  const wrapper = input && input.closest ? input.closest(".planner-date-compact") : null;
  if (!wrapper) {
    return;
  }
  const textInput = wrapper.querySelector("input[type='text']");
  if (textInput) {
    textInput.value = userDashboardPlannerCompactDateInputValue(input.value || "");
    textInput.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function openPlannerDashboardDatePicker(button) {
  const wrapper = button && button.closest ? button.closest(".planner-date-compact") : null;
  const input = wrapper ? wrapper.querySelector("[data-dashboard-planner-date-picker-native]") : null;
  if (!input) {
    return;
  }
  const textInput = wrapper.querySelector("input[type='text']");
  const normalized = textInput ? normalizeUserDashboardPlannerDateInput(textInput.value) : "";
  if (normalized && /^\\d{4}-\\d{2}-\\d{2}$/.test(normalized)) {
    input.value = normalized;
  }
  if (typeof input.showPicker === "function") {
    input.showPicker();
  } else {
    input.focus();
    input.click();
  }
}

`;

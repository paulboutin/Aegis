export const SHELL_APPEARANCE_SETTINGS_JS = `
const appearanceStorageKey = "agentHarnessAppearance";
const customThemesStorageKey = "agentHarnessCustomThemes";
const appearancePresets = {
  original: { name: "Aegis", background: "#090a0c", surface: "#141820", accent: "#3ddc97", wallpaper: "grid" },
  fjord: { name: "Fjord", background: "#0d1824", surface: "#162638", accent: "#8fc5ff", wallpaper: "fjord" },
  ember: { name: "Ember", background: "#1d1113", surface: "#301d20", accent: "#ffb67b", wallpaper: "ember" }
};
const appearanceColors = { accent: "Accent", background: "Background", surface: "Panels" };
const appearanceWallpapers = { none: "None", grid: "Green grid", fjord: "Fjord", ember: "Ember", custom: "Your image" };
const appearanceImageFormat = /^data:image[/]jpeg;base64,[A-Za-z0-9+/=]+$/;
const defaultPanelTransparency = 25;
const maxPanelTransparency = 80;
let appearance = {
  ...appearancePresets.original, image: "", panelTransparency: defaultPanelTransparency, themeId: "", presetId: "original"
};
let appearanceDraft = { ...appearance };
let customAppearanceThemes = [];
let appearancePresetOverrides = {};
let appearancePreviewId = "";
let appearanceEditorBaseline = null;
let appearanceUploadId = 0;

function initializeAppearance() {
  customAppearanceThemes = readCustomAppearanceThemes();
  try {
    const saved = JSON.parse(localStorage.getItem(appearanceStorageKey) || "null");
    if (saved) {
      const image = appearanceImageFormat.test(saved.image) ? saved.image : "";
      for (const key of Object.keys(appearanceColors)) {
        if (isAppearanceColor(saved[key])) {
          appearance[key] = saved[key];
        }
      }
      if (Number.isInteger(saved.panelTransparency) && saved.panelTransparency >= 0 && saved.panelTransparency <= maxPanelTransparency) {
        appearance.panelTransparency = saved.panelTransparency;
      }
      appearance.image = image;
      if (customAppearanceThemes.some(function(theme) { return theme.id === saved.themeId; })) {
        appearance.themeId = saved.themeId;
      }
      const legacyPresetId = Object.keys(appearancePresets).find(function(id) {
        return appearancePresets[id].name === saved.name;
      }) || "original";
      appearance.presetId = appearance.themeId ? "" : saved.version >= 2 && saved.presetId === ""
        ? "" : Object.hasOwn(appearancePresets, saved.presetId) ? saved.presetId : legacyPresetId;
      if (typeof saved.name === "string" && saved.name.length <= 60) {
        appearance.name = saved.name;
      }
      const legacyDefault = !saved.version && saved.wallpaper === "none" && appearance.presetId === "original" &&
        Object.keys(appearanceColors).every(function(key) { return appearance[key] === appearancePresets.original[key]; });
      if (!legacyDefault && Object.hasOwn(appearanceWallpapers, saved.wallpaper) && (saved.wallpaper !== "custom" || image)) {
        appearance.wallpaper = saved.wallpaper;
      }
      if (saved.version >= 3) {
        for (const id of Object.keys(appearancePresets)) {
          const overrides = saved.presetOverrides?.[id];
          if (validAppearanceThemeValues(overrides)) {
            appearancePresetOverrides[id] = appearanceThemeValues(overrides);
          }
        }
      } else if (appearance.presetId && appearanceValuesDiffer(appearance, appearancePresetDefaults(appearance.presetId))) {
        appearancePresetOverrides[appearance.presetId] = appearanceThemeValues(appearance);
      }
    }
  } catch {
    // The default theme is available when browser storage is unavailable.
  }
  appearanceDraft = { ...appearance };
  if (!appearance.presetId && !appearance.themeId && appearance.name) {
    const id = "custom-" + appearance.name.toLowerCase();
    if (!customAppearanceThemes.some(function(theme) { return theme.id === id; })) {
      appearanceDraft.themeId = id;
    }
  }
  applyAppearance();
}

function isAppearanceColor(value) {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function validAppearanceThemeValues(theme) {
  return theme && Object.keys(appearanceColors).every(function(key) { return isAppearanceColor(theme[key]); }) &&
    Number.isInteger(theme.panelTransparency) && theme.panelTransparency >= 0 && theme.panelTransparency <= maxPanelTransparency &&
    Object.hasOwn(appearanceWallpapers, theme.wallpaper) &&
    (theme.wallpaper !== "custom" || appearanceImageFormat.test(theme.image));
}

function readCustomAppearanceThemes() {
  try {
    const themes = JSON.parse(localStorage.getItem(customThemesStorageKey) || "[]");
    return Array.isArray(themes) ? themes.filter(function(theme) {
      return validAppearanceThemeValues(theme) && typeof theme.id === "string" && typeof theme.name === "string";
    }) : [];
  } catch {
    return [];
  }
}

function appearanceThemeValues(theme) {
  return {
    accent: theme.accent,
    background: theme.background,
    surface: theme.surface,
    wallpaper: theme.wallpaper,
    image: theme.wallpaper === "custom" ? theme.image : "",
    panelTransparency: theme.panelTransparency
  };
}

function appearanceAsset(wallpaper) {
  if (wallpaper === "grid") {
    return "/assets/themes/green-grid.png?v=4";
  }
  return wallpaper === "fjord" || wallpaper === "ember" ? "/assets/themes/" + wallpaper + ".jpg" : "";
}

function appearanceWallpaperCss(theme) {
  const url = theme.wallpaper === "custom" ? theme.image : appearanceAsset(theme.wallpaper);
  return url ? "url(" + JSON.stringify(url) + ")" : "none";
}

function applyAppearance(theme = appearance) {
  const root = document.documentElement;
  const rgb = theme.accent.slice(1).match(/../g).map(function(hex) { return parseInt(hex, 16); });
  const luminance = rgb.map(function(channel) {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  const lightAccent = 0.2126 * luminance[0] + 0.7152 * luminance[1] + 0.0722 * luminance[2] >= 0.179;
  root.toggleAttribute("data-aegis-custom-surfaces", theme.background !== appearancePresets.original.background || theme.surface !== appearancePresets.original.surface);
  root.dataset.aegisWallpaper = theme.wallpaper;
  root.style.setProperty("--bg", theme.background);
  root.style.setProperty("--panel", theme.surface);
  root.style.setProperty("--accent", theme.accent);
  root.style.setProperty("--accent-rgb", rgb.join(", "));
  if (theme.accent === appearancePresets.original.accent) {
    root.style.removeProperty("--accent-ink");
  } else {
    root.style.setProperty("--accent-ink", lightAccent ? "#000000" : "#ffffff");
  }
  root.style.setProperty("--appearance-wallpaper", appearanceWallpaperCss(theme));
  root.style.setProperty("--appearance-panel-transparency", theme.panelTransparency + "%");
}

function appearanceId(theme) {
  return theme.themeId || theme.presetId;
}

function appearanceValuesDiffer(theme, base) {
  const baseline = appearanceThemeValues(base);
  return Object.entries(appearanceThemeValues(theme)).some(function(entry) {
    return baseline[entry[0]] !== entry[1];
  });
}

function appearancePresetDefaults(id) {
  return { ...appearancePresets[id], image: "", panelTransparency: defaultPanelTransparency };
}

function appearancePresetSettings(id) {
  return { ...appearancePresetDefaults(id), ...appearancePresetOverrides[id], themeId: "", presetId: id };
}

function appearanceTheme(id) {
  if (Object.hasOwn(appearancePresets, id)) {
    return appearancePresetSettings(id);
  }
  const theme = customAppearanceThemes.find(function(item) { return item.id === id; });
  return theme ? { ...appearanceThemeValues(theme), name: theme.name, themeId: id, presetId: "" } : null;
}

function newAppearanceThemeId() {
  const id = appearanceDraft.themeId;
  return id && !appearanceTheme(id) ? id : "";
}

function appearanceThemeCard(id, theme, draft) {
  const builtIn = Object.hasOwn(appearancePresets, id);
  const selected = appearanceId(appearance) === id;
  const preview = appearancePreviewId === id;
  const styles = "--preset-bg:" + theme.background + ";--preset-surface:" + theme.surface +
    ";--preset-accent:" + theme.accent + ";--preset-wallpaper:" + appearanceWallpaperCss(theme);
  const safeId = escapeAttr(id);
  const name = escapeAttr(theme.name);
  return "<article class='appearance-preset' data-appearance-wallpaper='" + escapeAttr(theme.wallpaper) +
    "' data-appearance-active='" + selected + "' style='" + escapeAttr(styles) + "'>" +
    "<button type='button' class='appearance-preset-select' data-appearance-preset='" + safeId +
    "' aria-label='Preview " + name + "' aria-pressed='" + preview + "'>" +
    "<span class='appearance-preset-preview' aria-hidden='true'><span class='appearance-mini-window'>" +
      "<span class='appearance-mini-sidebar'><i></i><i></i><i></i></span>" +
      "<span class='appearance-mini-content'><i></i><i></i></span>" +
    "</span></span></button><div class='appearance-preset-label'><strong title='" + name + "'>" + escapeHtml(theme.name) +
    "</strong><span class='appearance-preset-state'>" +
    (builtIn && Object.hasOwn(appearancePresetOverrides, id) ? "<span class='appearance-modified'>Modified</span>" : "") +
    (draft ? "<span class='appearance-draft-label'>Draft</span>" : "") +
    "<span class='appearance-selected'" + (selected ? "" : " hidden") + "><i class='fa-solid fa-check' aria-hidden='true'></i> Selected</span>" +
    "<span class='appearance-preview-label'" + (preview && !selected ? "" : " hidden") + ">Preview</span>" +
    "<button type='button' class='appearance-card-set' data-appearance-set='" + safeId + "' aria-label='Set " + name +
    " as global theme'" + (preview && !selected && !draft ? "" : " hidden") + ">Set theme</button>" +
    "<button type='button' class='panel-icon appearance-card-icon' data-appearance-edit='" + safeId + "' aria-label='Edit " +
    name + "' title='Edit theme'" + (preview ? "" : " hidden") + "><i class='fa-solid fa-pen' aria-hidden='true'></i></button>" +
    (builtIn ? "" : "<button type='button' class='panel-icon appearance-card-icon appearance-preset-delete' data-appearance-delete='" +
      safeId + "' aria-label='Delete " + name + "' title='Delete theme'><i class='fa-regular fa-trash-can' aria-hidden='true'></i></button>") +
    "</span></div></article>";
}

function appearanceSettingsHtml() {
  const presets = Object.keys(appearancePresets).map(function(id) {
    return appearanceThemeCard(id, appearancePresetSettings(id));
  }).join("");
  const draft = newAppearanceThemeId();
  const custom = (draft ? appearanceThemeCard(draft, appearanceDraft, true) : "") + customAppearanceThemes.map(function(theme) {
    return appearanceThemeCard(theme.id, theme);
  }).join("");
  return "<div class='appearance-settings'><section class='appearance-presets'><div class='appearance-theme-header'><h4>Theme presets</h4>" +
    "<div class='appearance-theme-actions'><button type='button' class='settings-secondary-button' data-appearance-action='blank'>Add theme</button></div></div>" +
    "<div class='appearance-preset-grid'>" + presets + "</div></section>" +
    (custom ? "<section class='appearance-presets'><h4>Your themes</h4><div class='appearance-preset-grid'>" + custom + "</div></section>" : "") +
    "<p class='appearance-status' role='status'></p></div>";
}

function syncAppearanceGallery(message) {
  const panel = document.querySelector(".appearance-settings");
  if (!panel) {
    return;
  }
  panel.querySelectorAll("[data-appearance-preset]").forEach(function(button) {
    const id = button.dataset.appearancePreset;
    const card = button.closest(".appearance-preset");
    const selected = appearanceId(appearance) === id;
    const preview = appearancePreviewId === id;
    button.setAttribute("aria-pressed", String(preview));
    card.dataset.appearanceActive = String(selected);
    card.querySelector(".appearance-selected").hidden = !selected;
    card.querySelector(".appearance-preview-label").hidden = !preview || selected;
    card.querySelector("[data-appearance-edit]").hidden = !preview;
    card.querySelector("[data-appearance-set]").hidden = !preview || selected || id === newAppearanceThemeId();
  });
  panel.querySelector(".appearance-status").textContent = message || "";
}

function previewAppearanceTheme(id) {
  const draft = newAppearanceThemeId();
  const theme = id === draft ? appearanceDraft : appearanceTheme(id);
  if (!theme) {
    return;
  }
  appearanceDraft = { ...theme };
  appearancePreviewId = id;
  applyAppearance(appearanceDraft);
  if (draft && draft !== id) {
    renderSettingsDetail();
    focusAppearanceTheme(id);
  }
  syncAppearanceGallery();
}

function endAppearancePreview() {
  if (!appearancePreviewId) {
    return;
  }
  appearanceUploadId++;
  document.getElementById("appearance-editor")?.remove();
  appearanceEditorBaseline = null;
  appearancePreviewId = "";
  appearanceDraft = { ...appearance };
  applyAppearance();
  renderSettingsDetail();
}

function storeAppearance(next, overrides) {
  localStorage.setItem(appearanceStorageKey, JSON.stringify({ ...next, presetOverrides: overrides, version: 3 }));
}

function storeCustomAppearanceThemes(previous, next, active, overrides) {
  localStorage.setItem(customThemesStorageKey, JSON.stringify(next));
  if (active) {
    try {
      storeAppearance(active, overrides);
    } catch (error) {
      localStorage.setItem(customThemesStorageKey, JSON.stringify(previous));
      throw error;
    }
  }
}

function setGlobalAppearanceTheme(id) {
  if (id !== appearancePreviewId) {
    return;
  }
  const theme = appearanceTheme(id);
  if (!theme) {
    return;
  }
  try {
    storeAppearance(theme, appearancePresetOverrides);
  } catch {
    syncAppearanceGallery("Theme could not be set. Browser storage is unavailable.");
    return;
  }
  appearance = theme;
  syncAppearanceGallery();
  focusAppearanceTheme(id);
}

function focusAppearanceTheme(id) {
  for (const card of document.querySelectorAll("[data-appearance-preset]")) {
    if (card.dataset.appearancePreset === id) {
      card.focus({ preventScroll: true });
      return;
    }
  }
}

function appearanceEditorHtml() {
  const colors = Object.entries(appearanceColors).map(function(entry) {
    const [key, label] = entry;
    const id = "appearance-" + key;
    return "<div class='appearance-color'><label for='" + id + "-hex'>" + label + "</label>" +
      "<div class='appearance-color-control'><input type='color' aria-label='Pick " + label.toLowerCase() +
      " color' data-appearance-color='" + key + "' value='" + appearanceDraft[key] + "'>" +
      "<input id='" + id + "-hex' type='text' maxlength='7' spellcheck='false' autocomplete='off' data-appearance-color='" + key +
      "' value='" + appearanceDraft[key].toUpperCase() + "'></div></div>";
  }).join("");
  const wallpapers = Object.entries(appearanceWallpapers).map(function(entry) {
    const [id, name] = entry;
    return "<option value='" + id + "'" + (id === appearanceDraft.wallpaper ? " selected" : "") +
      (id === "custom" && !appearanceDraft.image ? " hidden disabled" : "") + ">" + name + "</option>";
  }).join("");
  return "<header><h3 id='appearance-editor-title'>Edit " + escapeHtml(appearanceDraft.name) + "</h3>" +
    "<button class='panel-icon' type='button' data-appearance-editor-action='close' aria-label='Close'>&times;</button></header>" +
    "<section class='appearance-editor-section'><h4>Colors</h4><div class='appearance-color-grid'>" + colors + "</div>" +
    "<div class='appearance-transparency'><label for='appearance-panel-transparency'>Panel transparency</label>" +
    "<span id='appearance-panel-transparency-value' aria-hidden='true'></span>" +
    "<input id='appearance-panel-transparency' type='range' min='0' max='" + maxPanelTransparency +
    "' step='5' value='" + appearanceDraft.panelTransparency + "'></div></section>" +
    "<section class='appearance-editor-section'><h4><label for='appearance-wallpaper'>Wallpaper</label></h4>" +
    "<div class='appearance-wallpaper-preview' aria-hidden='true'><span class='appearance-panel-preview'>" +
    "<i class='brand-emblem'></i> Panel preview</span></div>" +
    "<div class='appearance-wallpaper-controls'><select id='appearance-wallpaper'>" + wallpapers + "</select>" +
    "<label class='appearance-upload'><i class='fa-solid fa-arrow-up-from-bracket' aria-hidden='true'></i> Upload image" +
    "<input type='file' id='appearance-image' accept='image/jpeg,image/png,image/webp'></label></div></section>" +
    "<div class='appearance-editor-feedback'><p class='appearance-status' role='status'></p><footer class='appearance-theme-actions'>" +
    "<button type='button' class='settings-secondary-button' data-appearance-editor-action='reset'>Reset to default</button>" +
    "<button type='button' class='settings-secondary-button' data-appearance-editor-action='copy'>Save as a new theme</button>" +
    "<button type='button' class='settings-save-button' data-appearance-editor-action='save'>Save changes</button></footer></div>";
}

function syncAppearanceEditor(message) {
  const editor = document.getElementById("appearance-editor");
  if (!editor) {
    return;
  }
  editor.querySelectorAll("[data-appearance-color]").forEach(function(input) {
    const color = appearanceDraft[input.dataset.appearanceColor];
    input.value = input.type === "color" ? color : color.toUpperCase();
  });
  const wallpaper = editor.querySelector("#appearance-wallpaper");
  const custom = wallpaper.querySelector("[value='custom']");
  custom.hidden = custom.disabled = !appearanceDraft.image;
  wallpaper.value = appearanceDraft.wallpaper;
  const percent = appearanceDraft.panelTransparency + "%";
  const range = editor.querySelector("#appearance-panel-transparency");
  range.value = appearanceDraft.panelTransparency;
  range.setAttribute("aria-valuetext", percent + " transparent");
  editor.querySelector("#appearance-panel-transparency-value").textContent = percent;
  const preview = editor.querySelector(".appearance-wallpaper-preview");
  preview.dataset.previewWallpaper = appearanceDraft.wallpaper;
  preview.style.setProperty("--preview-background", appearanceDraft.background);
  preview.style.setProperty("--preview-panel", appearanceDraft.surface);
  preview.style.setProperty("--preview-accent", appearanceDraft.accent);
  preview.style.setProperty("--preview-transparency", percent);
  preview.style.setProperty("--preview-wallpaper", appearanceWallpaperCss(appearanceDraft));
  const draft = Boolean(newAppearanceThemeId());
  const changed = appearanceValuesDiffer(appearanceDraft, appearanceEditorBaseline);
  editor.querySelector("[data-appearance-editor-action='save']").disabled = !draft && !changed;
  editor.querySelector("[data-appearance-editor-action='copy']").hidden = draft;
  editor.querySelector("[data-appearance-editor-action='reset']").hidden =
    !appearanceDraft.presetId || !Object.hasOwn(appearancePresetOverrides, appearanceDraft.presetId);
  editor.querySelector(".appearance-status").textContent = message || "";
}

function openAppearanceEditor() {
  if (!appearancePreviewId || document.getElementById("appearance-editor")) {
    return;
  }
  appearanceEditorBaseline = { ...appearanceDraft };
  const dialog = document.createElement("dialog");
  dialog.id = "appearance-editor";
  dialog.className = "shell-dialog-card settings-text-dialog appearance-editor";
  dialog.setAttribute("aria-labelledby", "appearance-editor-title");
  dialog.innerHTML = appearanceEditorHtml();
  dialog.addEventListener("cancel", function(event) {
    event.preventDefault();
    closeAppearanceEditor();
  });
  dialog.addEventListener("click", function(event) {
    const action = event.target.closest("[data-appearance-editor-action]");
    if (action) {
      void handleAppearanceEditorAction(action.dataset.appearanceEditorAction);
    }
  });
  dialog.addEventListener("input", function(event) {
    const input = event.target;
    if (input.type === "range" || input.type === "color" || (input.dataset.appearanceColor && isAppearanceColor(input.value))) {
      handleAppearanceChange(input);
    }
  });
  dialog.addEventListener("change", function(event) { handleAppearanceChange(event.target); });
  dialog.addEventListener("keydown", function(event) {
    if (event.key === "Enter" && event.target.matches("input[type='text'][data-appearance-color]")) {
      event.preventDefault();
      handleAppearanceChange(event.target);
    }
  });
  document.body.appendChild(dialog);
  syncAppearanceEditor();
  dialog.showModal();
}

function closeAppearanceEditor() {
  const draft = newAppearanceThemeId();
  appearanceUploadId++;
  document.getElementById("appearance-editor")?.remove();
  appearanceDraft = { ...(draft ? appearance : appearanceEditorBaseline) };
  appearanceEditorBaseline = null;
  if (draft) {
    appearancePreviewId = "";
    applyAppearance();
    renderSettingsDetail();
    document.querySelector("[data-appearance-action='blank']")?.focus({ preventScroll: true });
  } else {
    applyAppearance(appearanceDraft);
    focusAppearanceTheme(appearancePreviewId);
  }
}

function stageAppearance(next) {
  appearanceDraft = next;
  applyAppearance(appearanceDraft);
  syncAppearanceEditor();
}

async function promptAppearanceName(title, label) {
  const name = await openShellTextOverlay({ title, label: "Theme name", confirmLabel: label, settingsStyle: true });
  if (!name) {
    return null;
  }
  if (name.length > 60 || Object.values(appearancePresets).concat(readCustomAppearanceThemes()).some(function(theme) {
    return theme.name.toLowerCase() === name.toLowerCase();
  })) {
    return { error: name.length > 60 ? "Use a theme name of 60 characters or fewer." : "That theme name is already in use." };
  }
  return { name, id: "custom-" + name.toLowerCase() };
}

async function startBlankAppearanceTheme(button) {
  const result = await promptAppearanceName("Add theme", "Create draft");
  if (!button.isConnected || shellState.view !== "settings" || shellState.settings.activeCardId !== "appearance") {
    return;
  }
  button.focus({ preventScroll: true });
  if (!result || result.error) {
    syncAppearanceGallery(result?.error);
    return;
  }
  appearanceDraft = {
    ...appearancePresetDefaults("original"), name: result.name, accent: "#a6afbd", wallpaper: "none",
    image: "", panelTransparency: 0, themeId: result.id, presetId: ""
  };
  appearancePreviewId = result.id;
  applyAppearance(appearanceDraft);
  renderSettingsDetail();
  openAppearanceEditor();
}

function saveAppearanceEditor(copy, reset) {
  const id = appearancePreviewId;
  const previous = readCustomAppearanceThemes();
  const overrides = { ...appearancePresetOverrides };
  let next = appearanceDraft;
  let themes = previous;
  if (copy || next.themeId) {
    const customId = copy ? copy.id : next.themeId;
    if ((copy || newAppearanceThemeId()) && previous.some(function(item) { return item.id === customId; })) {
      syncAppearanceEditor("That theme name is already in use.");
      return;
    }
    next = { ...next, name: copy?.name || next.name, themeId: customId, presetId: "" };
    const saved = { ...appearanceThemeValues(next), name: next.name, id: customId };
    themes = previous.some(function(item) { return item.id === customId; })
      ? previous.map(function(item) { return item.id === customId ? saved : item; })
      : previous.concat(saved);
    if (copy && appearanceDraft.presetId) {
      delete overrides[appearanceDraft.presetId];
    }
  } else if (reset || !appearanceValuesDiffer(next, appearancePresetDefaults(id))) {
    delete overrides[id];
  } else {
    overrides[id] = appearanceThemeValues(next);
  }
  const active = appearanceId(appearance) !== id ? appearance :
    copy ? (appearanceDraft.presetId ? { ...appearancePresetDefaults(id), presetId: id, themeId: "" } : appearance) : next;
  try {
    if (themes !== previous) {
      storeCustomAppearanceThemes(previous, themes, active, overrides);
    } else {
      storeAppearance(active, overrides);
    }
  } catch {
    syncAppearanceEditor("Theme could not be saved. Browser storage is full or unavailable.");
    return;
  }
  appearance = active;
  appearancePresetOverrides = overrides;
  customAppearanceThemes = themes;
  appearanceUploadId++;
  appearanceDraft = { ...next };
  appearanceEditorBaseline = { ...next };
  appearancePreviewId = appearanceId(next);
  applyAppearance(next);
  renderSettingsDetail();
  document.getElementById("appearance-editor-title").textContent = "Edit " + next.name;
  syncAppearanceEditor("Changes saved.");
}

async function handleAppearanceEditorAction(action) {
  if (action === "close") {
    closeAppearanceEditor();
    return;
  }
  if (action === "save") {
    saveAppearanceEditor();
    return;
  }
  const editor = document.getElementById("appearance-editor");
  editor.close();
  if (action === "copy") {
    const result = await promptAppearanceName("Save as a new theme", "Save theme");
    if (!editor.isConnected) {
      return;
    }
    editor.showModal();
    if (result?.error) {
      syncAppearanceEditor(result.error);
    } else if (result) {
      saveAppearanceEditor(result);
    }
  } else if (action === "reset") {
    const name = appearanceDraft.name;
    const confirmed = await openShellConfirmOverlay({
      title: "Reset " + name + "?",
      message: "Restore the built-in colors, wallpaper, and panel transparency for " + name + ".",
      confirmLabel: "Reset theme",
      confirmValue: true,
      settingsStyle: true
    });
    if (!editor.isConnected) {
      return;
    }
    editor.showModal();
    if (confirmed) {
      appearanceDraft = { ...appearancePresetDefaults(appearancePreviewId), presetId: appearancePreviewId, themeId: "" };
      saveAppearanceEditor(null, true);
    }
  }
}

async function deleteCustomAppearanceTheme(button) {
  const id = button.dataset.appearanceDelete;
  const draft = id === newAppearanceThemeId();
  const theme = draft ? appearanceDraft : appearanceTheme(id);
  if (!theme?.themeId) {
    return;
  }
  const applied = appearanceId(appearance) === id;
  const confirmed = await openShellConfirmOverlay({
    title: "Delete " + theme.name + "?",
    message: "This removes " + theme.name + " from Your themes." + (applied ? " Aegis will become the active theme." : ""),
    confirmLabel: "Delete theme",
    confirmValue: true,
    settingsStyle: true,
    danger: true
  });
  if (!button.isConnected || !confirmed) {
    button.isConnected && button.focus({ preventScroll: true });
    return;
  }
  const fallback = appearancePresetSettings("original");
  if (!draft) {
    const previous = readCustomAppearanceThemes();
    const remaining = previous.filter(function(item) { return item.id !== id; });
    try {
      storeCustomAppearanceThemes(previous, remaining, applied ? fallback : null, appearancePresetOverrides);
    } catch {
      syncAppearanceGallery("Theme could not be deleted. Browser storage is unavailable.");
      return;
    }
    customAppearanceThemes = remaining;
  }
  if (applied) {
    appearance = fallback;
  }
  if (appearancePreviewId === id || (applied && !appearancePreviewId)) {
    appearancePreviewId = "";
    appearanceDraft = { ...appearance };
    applyAppearance();
  }
  renderSettingsDetail();
  focusAppearanceTheme(appearancePreviewId || appearanceId(appearance));
}

async function handleAppearanceClick(target) {
  const remove = target.closest("[data-appearance-delete]");
  if (remove) {
    await deleteCustomAppearanceTheme(remove);
    return;
  }
  const set = target.closest("[data-appearance-set]");
  if (set) {
    setGlobalAppearanceTheme(set.dataset.appearanceSet);
    return;
  }
  if (target.closest("[data-appearance-edit]")) {
    openAppearanceEditor();
    return;
  }
  const preset = target.closest("[data-appearance-preset]");
  if (preset) {
    previewAppearanceTheme(preset.dataset.appearancePreset);
    return;
  }
  const blank = target.closest("[data-appearance-action='blank']");
  if (blank) {
    await startBlankAppearanceTheme(blank);
  }
}

function handleAppearanceChange(input) {
  const key = input.dataset.appearanceColor;
  if (Object.hasOwn(appearanceColors, key)) {
    const color = input.value.trim().toLowerCase();
    if (!isAppearanceColor(color)) {
      syncAppearanceEditor("Enter a six-digit hex color, such as #3DDC97.");
      return;
    }
    stageAppearance({ ...appearanceDraft, [key]: color });
  } else if (input.id === "appearance-wallpaper") {
    appearanceUploadId++;
    stageAppearance({ ...appearanceDraft, wallpaper: input.value });
  } else if (input.id === "appearance-panel-transparency") {
    stageAppearance({ ...appearanceDraft, panelTransparency: input.valueAsNumber });
  } else if (input.id === "appearance-image" && input.files[0]) {
    const file = input.files[0];
    input.value = "";
    void uploadAppearanceImage(file);
  }
}

async function uploadAppearanceImage(file) {
  const uploadId = ++appearanceUploadId;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024) {
    syncAppearanceEditor("Choose a JPG, PNG, or WebP image under 20 MB.");
    return;
  }
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.8);
    if (uploadId === appearanceUploadId) {
      stageAppearance({ ...appearanceDraft, wallpaper: "custom", image: data });
    }
  } catch {
    if (uploadId === appearanceUploadId) {
      syncAppearanceEditor("That image could not be opened. Try another file.");
    }
  } finally {
    URL.revokeObjectURL(source);
  }
}
`;

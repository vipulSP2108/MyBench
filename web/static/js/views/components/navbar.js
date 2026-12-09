/**
 * Navigation Bar & Header Component
 * Handles theme toggles, code style selection, view navigation tabs, and problem prev/next arrows.
 */

import { state } from "../../models/state.js";
import { el, showToast } from "../../utils.js";

const DEFAULT_CODE = { light: "light-syntax", dark: "dark-syntax" };
const LAST_PICK_KEY = "sqlmaster_last_code_by_theme";

export const NavbarComponent = {
  /** Colour scheme the user last picked for a given mode (light or dark). */
  lastCodeFor(mode) {
    try {
      const stored = JSON.parse(localStorage.getItem(LAST_PICK_KEY) || "{}");
      const v = stored[mode];
      if (v && ["light-syntax", "green-syntax", "dark-syntax"].includes(v)) return v;
    } catch (e) {}
    return DEFAULT_CODE[mode];
  },

  rememberCode(mode, code) {
    try {
      const stored = JSON.parse(localStorage.getItem(LAST_PICK_KEY) || "{}");
      stored[mode] = code;
      localStorage.setItem(LAST_PICK_KEY, JSON.stringify(stored));
    } catch (e) {}
  },

  /** Highlights the theme menu entry that matches the current theme + colour scheme. */
  syncThemeMenu() {
    document.querySelectorAll(".header-theme-option, .theme-card").forEach(btn => {
      const match = btn.dataset.themeVal === state.theme &&
        (btn.dataset.codeVal === state.codeTheme || state.theme === "light" && btn.dataset.themeVal === "light");
      btn.classList.toggle("active", match);
      btn.setAttribute("aria-pressed", String(match));
    });
  },

  labelFor(mode, code) {
    if (mode === "light") return "Paper";
    return { "light-syntax": "Charcoal", "green-syntax": "Midnight", "dark-syntax": "Violet" }[code] || "Dark";
  },

  applyTheme(themeName) {
    state.theme = themeName;
    localStorage.setItem("sqlmaster_theme", themeName);
    document.documentElement.setAttribute("data-theme", themeName);
    document.body.setAttribute("data-theme", themeName);
    document.documentElement.setAttribute("data-code-theme", state.codeTheme);
    document.body.setAttribute("data-code-theme", state.codeTheme);

    const iconEl = el("theme-toggle-icon");
    if (iconEl) {
      iconEl.innerHTML = themeName === "dark"
        ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`
        : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
    }

    const themeSelect = el("setting-theme");
    if (themeSelect) {
      themeSelect.value = themeName;
    }

    NavbarComponent.syncThemeMenu();
    setTimeout(() => { if (state.editor) state.editor.refresh(); }, 50);
    document.dispatchEvent(new CustomEvent('themeChanged', { detail: { theme: themeName } }));
  },

  toggleTheme() {
    const next = state.theme === "dark" ? "light" : "dark";
    // Go back to the colour scheme the user last chose for that mode, not a fixed default
    const code = NavbarComponent.lastCodeFor(next);
    NavbarComponent.applyTheme(next);
    NavbarComponent.applyCodeTheme(code);
  },

  applyCodeTheme(themeName, isPlain = null) {
    const validThemes = ["light-syntax", "green-syntax", "dark-syntax"];
    if (themeName) {
      if (!validThemes.includes(themeName)) {
        themeName = "light-syntax";
      }
      state.codeTheme = themeName;
      state.settings.codeTheme = themeName;
      localStorage.setItem("sqlmaster_code_theme", themeName);
      NavbarComponent.rememberCode(state.theme, themeName);
    } else {
      if (!validThemes.includes(state.codeTheme)) {
        state.codeTheme = "light-syntax";
        state.settings.codeTheme = state.codeTheme;
        localStorage.setItem("sqlmaster_code_theme", state.codeTheme);
      }
    }

    if (isPlain !== null) {
      state.plainMode = isPlain;
      state.settings.plainMode = isPlain;
      localStorage.setItem("sqlmaster_plain_mode", String(isPlain));
    }

    localStorage.setItem("sqlmaster_settings", JSON.stringify(state.settings));

    document.documentElement.setAttribute("data-theme", state.theme);
    document.body.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-code-theme", state.codeTheme);
    document.body.setAttribute("data-code-theme", state.codeTheme);
    document.documentElement.setAttribute("data-syntax-mode", state.plainMode ? "plain" : "highlighted");
    document.body.setAttribute("data-syntax-mode", state.plainMode ? "plain" : "highlighted");

    const plainBadge = el("editor-plain-badge");
    if (plainBadge) plainBadge.hidden = !state.plainMode;

    const plainBtn = el("btn-toggle-plain-mode");
    if (plainBtn) {
      plainBtn.classList.toggle("active", state.plainMode);
      plainBtn.setAttribute("aria-pressed", String(state.plainMode));
    }

    NavbarComponent.syncThemeMenu();

    const settingCodeTheme = el("setting-code-theme");
    if (settingCodeTheme) settingCodeTheme.value = state.codeTheme;

    const settingPlainMode = el("setting-plain-mode");
    if (settingPlainMode) settingPlainMode.checked = state.plainMode;

    if (state.editor) state.editor.refresh();
  },

  togglePlainMode() {
    const next = !state.plainMode;
    NavbarComponent.applyCodeTheme(null, next);
    showToast(next ? "Interview mode on: no syntax colours or suggestion labels" : "Interview mode off");
  },

  updateProgressUI() {
    const solvedCount = state.solvedSlugs.size;
    const total = state.questions.length || 100;
    const textEl = el("solved-stats-text");
    if (textEl) textEl.textContent = `${solvedCount} / ${total}`;
    const pill = el("header-progress-pill");
    if (pill) {
      pill.style.setProperty("--progress", `${total ? (solvedCount / total) * 100 : 0}%`);
      pill.title = `${solvedCount} of ${total} solved`;
    }
  }
};

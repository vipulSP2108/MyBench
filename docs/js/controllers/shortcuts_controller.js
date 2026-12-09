/**
 * Shell & Shortcuts Controller
 * Header, drawer, theme menu, practice toolbar and global keyboard shortcuts.
 * Page-specific controls are bound by their own page modules.
 */

import { state } from "../models/state.js";
import { NavbarComponent } from "../views/components/navbar.js";
import { DrawerComponent } from "../views/components/drawer.js";
import { EditorComponent } from "../views/components/editor.js";
import { DescriptionComponent } from "../views/components/description.js";
import { TestcaseComponent } from "../views/components/testcase.js";
import { SplitterComponent } from "../views/components/splitter.js";
import { confirmDialog } from "../views/components/dialog.js";
import { FilterController } from "./filter_controller.js";
import { PracticeController } from "./practice_controller.js";
import { el, showToast } from "../utils.js";

const on = (id, event, handler) => el(id)?.addEventListener(event, handler);

function toggleShortcuts(force) {
  const modal = el("shortcuts-modal");
  if (!modal) return;
  const open = force ?? modal.style.display !== "flex";
  modal.style.display = open ? "flex" : "none";
  if (open) el("btn-close-shortcuts-modal")?.focus();
}

function setThemeMenu(open) {
  const menu = el("header-theme-menu");
  if (menu) menu.hidden = !open;
  el("btn-theme-toggle")?.setAttribute("aria-expanded", String(open));
}

const isTyping = () => {
  const node = document.activeElement;
  return !!node && (node.tagName === "INPUT" || node.tagName === "TEXTAREA" || node.tagName === "SELECT" || node.isContentEditable);
};

export const ShortcutsController = {
  setupEventListeners() {
    document.querySelectorAll("[data-nav]").forEach(btn => {
      btn.addEventListener("click", () => state.emit("switchView", btn.dataset.nav));
    });

    on("btn-shortcuts-toggle", "click", () => toggleShortcuts());
    on("btn-close-shortcuts-modal", "click", () => toggleShortcuts(false));
    on("shortcuts-modal", "click", (e) => { if (e.target.id === "shortcuts-modal") toggleShortcuts(false); });

    // Theme menu
    on("btn-theme-toggle", "click", () => setThemeMenu(el("header-theme-menu")?.hidden));
    document.querySelectorAll(".header-theme-option").forEach(btn => {
      btn.addEventListener("click", () => {
        NavbarComponent.applyTheme(btn.dataset.themeVal);
        NavbarComponent.applyCodeTheme(btn.dataset.codeVal);
        setThemeMenu(false);
      });
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#header-theme-wrap")) setThemeMenu(false);
    });

    // Question drawer
    on("btn-toggle-problem-list", "click", DrawerComponent.toggleDrawer);
    on("btn-close-drawer", "click", DrawerComponent.closeDrawer);
    on("drawer-backdrop", "click", DrawerComponent.closeDrawer);
    ShortcutsController.bindDrawerFilters();

    // Question navigation
    on("btn-prev-q", "click", () => state.emit("navigateQuestion", -1));
    on("btn-next-q", "click", () => state.emit("navigateQuestion", 1));
    on("btn-random-q", "click", () => {
      const list = state.filteredQuestions.length > 0 ? state.filteredQuestions : state.questions;
      if (list.length) state.emit("navigateToQuestion", list[Math.floor(Math.random() * list.length)].slug);
    });

    // Practice toolbar
    on("btn-quick-run", "click", PracticeController.handleEditorPreview);
    on("btn-submit", "click", PracticeController.handleEditorRun);
    on("btn-format-code", "click", EditorComponent.formatEditorSQL);
    on("btn-toggle-plain-mode", "click", NavbarComponent.togglePlainMode);
    on("btn-reset-code", "click", async () => {
      if (!state.currentQuestion) return;
      const ok = await confirmDialog({
        title: "Reset the editor?",
        body: "Your query for this question is replaced with the starter template.",
        confirmLabel: "Reset",
        tone: "danger"
      });
      if (ok) PracticeController.setStarterTemplate(state.currentQuestion);
    });

    // Statement pane
    ["desc", "editorial", "notes"].forEach(tab => on(`tab-doc-${tab}`, "click", () => DescriptionComponent.setDocTab(tab)));
    on("btn-star-question", "click", () => state.emit("toggleStarCurrentQuestion"));
    on("btn-copy-solution", "click", () => {
      const sql = state.currentQuestion?.reference_sql;
      if (!sql) return;
      EditorComponent.setQueryCode(sql);
      PracticeController.setMobilePane("code");
      showToast("Solution copied to the editor");
    });
    on("btn-save-note", "click", DescriptionComponent.savePersonalNote);
    on("btn-delete-note", "click", () => DescriptionComponent.deletePersonalNote());
    on("user-note-input", "blur", () => {
      const typed = el("user-note-input")?.value.trim() || "";
      const saved = state.userNotes[state.currentQuestion?.slug] || "";
      if (typed !== saved) DescriptionComponent.savePersonalNote();
    });

    SplitterComponent.initWorkspaceSplitters();
    SplitterComponent.initPanelCollapseControls();
    SplitterComponent.applySavedLayout();
    TestcaseComponent.init();
    PracticeController.initWorkspace();

    window.addEventListener("keydown", ShortcutsController.handleGlobalKey, true);
  },

  bindDrawerFilters() {
    let highlighted = -1;

    on("search-input", "keydown", (e) => {
      const items = document.querySelectorAll(".drawer-q-item");
      if (e.key === "Escape") {
        e.preventDefault();
        highlighted = -1;
        DrawerComponent.closeDrawer();
        state.editor?.focus();
        return;
      }
      if (!items.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        highlighted = e.key === "ArrowDown" ? Math.min(highlighted + 1, items.length - 1) : Math.max(highlighted - 1, 0);
        items.forEach((it, i) => it.classList.toggle("keyboard-focus", i === highlighted));
        items[highlighted]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        (items[highlighted] || items[0]).click();
        highlighted = -1;
      }
    });

    const setSearch = (value) => {
      highlighted = -1;
      state.searchQuery = value;
      const clear = el("btn-clear-search");
      if (clear) clear.style.display = value ? "inline-flex" : "none";
      FilterController.filterAndSortQuestions();
    };
    on("search-input", "input", (e) => setSearch(e.target.value));
    on("btn-clear-search", "click", () => {
      el("search-input").value = "";
      setSearch("");
      el("search-input").focus();
    });

    on("sort-select", "change", (e) => {
      state.selectedSort = e.target.value;
      localStorage.setItem("sqlmaster_sort", state.selectedSort);
      FilterController.filterAndSortQuestions();
    });

    document.querySelectorAll(".adv-match-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".adv-match-btn").forEach(b => b.classList.toggle("active", b === btn));
        state.advMatchMode = btn.dataset.match || "all";
        FilterController.filterAndSortQuestions();
      });
    });

    on("btn-add-filter-rule", "click", () => {
      const used = state.advRules.map(r => r.field);
      const next = ["status", "starred", "notes", "difficulty", "company", "tags"].find(f => !used.includes(f)) || "tags";
      const values = next === "starred" ? ["starred"] : next === "notes" ? ["has_notes"] : [];
      state.advRules.push({ id: Date.now() + Math.random(), field: next, op: "is", values });
      FilterController.renderAdvFilterRules();
      FilterController.filterAndSortQuestions();
    });

    on("btn-minimize-adv-rules", "click", () => FilterController.toggleAdvRulesMinimized());

    on("btn-reset-adv-filter", "click", () => {
      state.advRules = [
        { id: 1, field: "status", op: "is", values: [] },
        { id: 2, field: "difficulty", op: "is", values: [] }
      ];
      state.advMatchMode = "all";
      document.querySelectorAll(".adv-match-btn").forEach(b => b.classList.toggle("active", b.dataset.match === "all"));
      FilterController.renderAdvFilterRules();
      FilterController.filterAndSortQuestions();
    });
  },

  handleGlobalKey(e) {
    const mod = e.metaKey || e.ctrlKey;
    const practice = state.currentView === "practice";

    if (e.key === "Escape") {
      if (el("header-theme-menu") && !el("header-theme-menu").hidden) return setThemeMenu(false);
      if (el("shortcuts-modal")?.style.display === "flex") return toggleShortcuts(false);
      if (el("restore-modal")?.style.display === "flex") {
        el("restore-modal").style.display = "none";
        return;
      }
      if (state.drawerOpen) DrawerComponent.closeDrawer();
      return;
    }

    if (mod && e.shiftKey && e.key.toLowerCase() === "f" && practice) {
      e.preventDefault();
      e.stopPropagation();
      return EditorComponent.formatEditorSQL();
    }
    if (e.altKey && e.code === "KeyM") {
      e.preventDefault();
      return NavbarComponent.togglePlainMode();
    }
    if (e.key === "?" && !isTyping() && !state.editor?.hasFocus()) {
      e.preventDefault();
      return toggleShortcuts();
    }
    if (mod && (e.code === "Slash" || e.key === "/") && practice) {
      e.preventDefault();
      e.stopPropagation();
      if (state.editor) EditorComponent.toggleSqlComment(state.editor);
      else if (el("sql-editor")) EditorComponent.toggleSqlCommentTextarea(el("sql-editor"));
      return;
    }
    if (e.altKey && e.code === "KeyQ") {
      e.preventDefault();
      return DrawerComponent.toggleDrawer();
    }
    if (e.altKey && (e.code === "BracketLeft" || e.code === "BracketRight") && practice) {
      e.preventDefault();
      return state.emit("navigateQuestion", e.code === "BracketLeft" ? -1 : 1);
    }

    if (!practice) return;
    // The editor binds the same keys itself; handling them here covers focus elsewhere in the workspace
    const run = state.settings.shortcutRun;
    const preview = state.settings.shortcutPreview;
    const isRun = (run === "cmd-enter" && mod && e.key === "Enter") ||
      (run === "shift-enter" && e.shiftKey && !mod && e.key === "Enter" && !isTyping()) ||
      (run === "cmd-s" && mod && e.key.toLowerCase() === "s");
    const isPreview = (preview === "cmd-quote" && mod && (e.key === "'" || e.key === '"')) ||
      (preview === "cmd-b" && mod && e.key.toLowerCase() === "b") ||
      (preview === "alt-enter" && e.altKey && e.key === "Enter");
    if (isRun || isPreview) {
      e.preventDefault();
      e.stopPropagation();
      if (isRun) PracticeController.handleEditorRun();
      else PracticeController.handleEditorPreview();
    }
  }
};

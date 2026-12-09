/**
 * Workspace Layout Component
 * Resizing, collapsing and maximizing the three panes. Everything is expressed as
 * classes and two CSS variables, so the small-screen layout can simply ignore it.
 */

import { state } from "../../models/state.js";
import { el } from "../../utils.js";

const refreshEditor = () => {
  if (state.editor) setTimeout(() => state.editor.refresh(), 60);
};

function setPressed(id, pressed, onTitle, offTitle) {
  const btn = el(id);
  if (!btn) return;
  btn.classList.toggle("active", pressed);
  btn.setAttribute("aria-pressed", String(pressed));
  btn.title = pressed ? onTitle : offTitle;
}

function setVar(name, px) {
  const workspace = el("split-workspace");
  if (!workspace) return;
  if (px) workspace.style.setProperty(name, `${Math.round(px)}px`);
  else workspace.style.removeProperty(name);
}

/** Drag with the pointer, nudge with the arrow keys, double-click to reset. */
function resizable(handle, { axis, size, apply, reset }) {
  if (!handle) return;
  const bodyClass = axis === "x" ? "is-resizing-v" : "is-resizing-h";
  let dragging = false;

  handle.tabIndex = 0;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging = true;
    handle.setPointerCapture?.(e.pointerId);
    handle.classList.add("active");
    document.body.classList.add(bodyClass);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    apply(axis === "x" ? e.clientX : e.clientY);
    state.editor?.refresh();
  });
  const stop = () => {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove("active");
    document.body.classList.remove(bodyClass);
    refreshEditor();
  };
  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);
  handle.addEventListener("dblclick", () => {
    reset();
    refreshEditor();
  });
  handle.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -24, ArrowUp: -24, ArrowRight: 24, ArrowDown: 24 }[e.key];
    const matches = axis === "x" ? /Left|Right/.test(e.key) : /Up|Down/.test(e.key);
    if (!step || !matches) return;
    e.preventDefault();
    apply(size() + step);
    refreshEditor();
  });
}

export const SplitterComponent = {
  applySavedLayout() {
    setVar("--desc-w", state.layout.descWidth);
    setVar("--editor-h", state.layout.editorHeight);
    if (state.layout.descCollapsed) SplitterComponent.setDescCollapsed(true);
    if (state.layout.testcaseCollapsed) SplitterComponent.setTestcaseCollapsed(true);
  },

  syncRailActiveTab() {
    const active = document.querySelector(".doc-tab.active")?.dataset.tab || "desc";
    document.querySelectorAll(".rail-tab-item").forEach(item => {
      item.classList.toggle("active", item.dataset.tab === active);
    });
  },

  setDescCollapsed(collapsed) {
    state.layout.descCollapsed = collapsed;
    localStorage.setItem("sqlmaster_desc_collapsed", String(collapsed));
    if (collapsed) SplitterComponent.setDescMaximized(false);
    el("split-workspace")?.classList.toggle("desc-collapsed", collapsed);
    SplitterComponent.syncRailActiveTab();
    refreshEditor();
  },

  setDescMaximized(maximized) {
    state.layout.descMaximized = maximized;
    el("split-workspace")?.classList.toggle("desc-maximized", maximized);
    setPressed("btn-maximize-desc", maximized, "Back to split view", "Full width");
    refreshEditor();
  },

  setEditorMaximized(maximized) {
    state.layout.editorMaximized = maximized;
    el("split-workspace")?.classList.toggle("editor-maximized", maximized);
    setPressed("btn-maximize-editor", maximized, "Back to split view", "Full width editor");
    refreshEditor();
  },

  setTestcaseCollapsed(collapsed) {
    state.layout.testcaseCollapsed = collapsed;
    localStorage.setItem("sqlmaster_testcase_collapsed", String(collapsed));
    if (collapsed && state.layout.testcaseMaximized) SplitterComponent.setTestcaseMaximized(false);
    el("testcase-panel")?.classList.toggle("collapsed", collapsed);
    el("editor-panel")?.classList.toggle("results-collapsed", collapsed);
    el("btn-toggle-testcase")?.setAttribute("aria-expanded", String(!collapsed));
    refreshEditor();
  },

  setTestcaseMaximized(maximized) {
    state.layout.testcaseMaximized = maximized;
    if (maximized && state.layout.testcaseCollapsed) SplitterComponent.setTestcaseCollapsed(false);
    el("testcase-panel")?.classList.toggle("maximized", maximized);
    el("editor-panel")?.classList.toggle("results-maximized", maximized);
    setPressed("btn-expand-testcase", maximized, "Restore results height", "Maximize results");
    refreshEditor();
  },

  initWorkspaceSplitters() {
    const workspace = el("split-workspace");
    const description = el("description-panel");
    const editor = el("editor-wrapper");
    const results = el("testcase-panel");
    if (!workspace || !description || !editor || !results) return;

    const setWidth = (width) => {
      const total = workspace.clientWidth;
      state.layout.descWidth = Math.max(260, Math.min(width, total - 380));
      localStorage.setItem("sqlmaster_desc_width", String(state.layout.descWidth));
      setVar("--desc-w", state.layout.descWidth);
    };
    const setHeight = (height) => {
      const available = results.getBoundingClientRect().bottom - editor.getBoundingClientRect().top;
      state.layout.editorHeight = Math.max(80, Math.min(height, available - 100));
      localStorage.setItem("sqlmaster_editor_height", String(state.layout.editorHeight));
      setVar("--editor-h", state.layout.editorHeight);
    };

    let widthFromKeys = false;
    const vertical = el("resizer-vertical");
    vertical?.addEventListener("keydown", () => { widthFromKeys = true; });
    vertical?.addEventListener("pointerdown", () => { widthFromKeys = false; });
    resizable(vertical, {
      axis: "x",
      size: () => description.offsetWidth,
      apply: (value) => setWidth(widthFromKeys ? value : value - workspace.getBoundingClientRect().left),
      reset: () => {
        state.layout.descWidth = null;
        localStorage.removeItem("sqlmaster_desc_width");
        setVar("--desc-w", null);
      }
    });

    let heightFromKeys = false;
    const horizontal = el("resizer-horizontal");
    horizontal?.addEventListener("keydown", () => { heightFromKeys = true; });
    horizontal?.addEventListener("pointerdown", () => {
      heightFromKeys = false;
      if (state.layout.testcaseCollapsed) SplitterComponent.setTestcaseCollapsed(false);
    });
    resizable(horizontal, {
      axis: "y",
      size: () => editor.offsetHeight,
      apply: (value) => setHeight(heightFromKeys ? value : value - editor.getBoundingClientRect().top),
      reset: () => {
        state.layout.editorHeight = null;
        localStorage.removeItem("sqlmaster_editor_height");
        setVar("--editor-h", null);
      }
    });
  },

  initPanelCollapseControls() {
    el("btn-collapse-desc")?.addEventListener("click", () => SplitterComponent.setDescCollapsed(true));
    el("btn-rail-expand")?.addEventListener("click", () => SplitterComponent.setDescCollapsed(false));
    document.querySelectorAll(".rail-tab-item").forEach(item => {
      item.addEventListener("click", () => {
        SplitterComponent.setDescCollapsed(false);
        if (item.dataset.tab) state.emit("setDocTab", item.dataset.tab);
      });
    });
    el("btn-maximize-desc")?.addEventListener("click", () => {
      SplitterComponent.setDescMaximized(!state.layout.descMaximized);
    });
    el("btn-maximize-editor")?.addEventListener("click", () => {
      SplitterComponent.setEditorMaximized(!state.layout.editorMaximized);
    });
    el("btn-toggle-testcase")?.addEventListener("click", () => {
      SplitterComponent.setTestcaseCollapsed(!state.layout.testcaseCollapsed);
    });
    el("btn-expand-testcase")?.addEventListener("click", () => {
      SplitterComponent.setTestcaseMaximized(!state.layout.testcaseMaximized);
    });
  }
};

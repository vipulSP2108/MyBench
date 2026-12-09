/**
 * Practice Controller
 * Runs and submits queries, records progress and drives the small-screen workspace.
 */

import { state, recordAttempt } from "../models/state.js";
import { Activity } from "../models/activity.js";
import { Engine } from "../models/engine.js";
import { Storage } from "../models/storage.js";
import { EditorComponent } from "../views/components/editor.js";
import { TestcaseComponent } from "../views/components/testcase.js";
import { DescriptionComponent } from "../views/components/description.js";
import { DrawerComponent } from "../views/components/drawer.js";
import { SplitterComponent } from "../views/components/splitter.js";
import { ContributeDialog } from "../views/components/contribute_dialog.js";
import { el, showToast } from "../utils.js";

const SOLVE_LOG = "sqlmaster_solve_log";
let running = false;

const modKey = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

const SHORTCUT_LABELS = {
  "cmd-enter": `${modKey}↵`,
  "shift-enter": "⇧↵",
  "cmd-s": `${modKey}S`,
  "cmd-quote": `${modKey}'`,
  "cmd-b": `${modKey}B`,
  "alt-enter": /Mac/.test(navigator.platform) ? "⌥↵" : "Alt+↵"
};

function chime() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    [523.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.09;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  } catch (_) {}
}

function markSolved(slug) {
  const first = !state.solvedSlugs.has(slug);
  if (!first) return false;
  Activity.log("solve");
  state.solvedSlugs.add(slug);
  state.attemptedSlugs.delete(slug);
  localStorage.setItem("sqlmaster_solved", JSON.stringify(Array.from(state.solvedSlugs)));
  localStorage.setItem("sqlmaster_attempted", JSON.stringify(Array.from(state.attemptedSlugs)));
  try {
    const log = JSON.parse(localStorage.getItem(SOLVE_LOG) || "{}");
    log[slug] = new Date().toISOString();
    localStorage.setItem(SOLVE_LOG, JSON.stringify(log));
  } catch (_) {}
  return true;
}

function refreshProgress(slug) {
  state.emit("progressUpdated");
  DrawerComponent.renderQuestionList();
  if (state.currentQuestion?.slug === slug) DescriptionComponent.renderQuestionDetail(state.currentQuestion);
}

function setBusy(mode, busy) {
  running = busy;
  const run = el("btn-quick-run");
  const submit = el("btn-submit");
  const spinner = el("btn-submit-spinner");
  if (run) run.disabled = busy;
  if (submit) submit.disabled = busy;
  if (spinner) spinner.style.display = busy && mode === "submit" ? "inline-block" : "none";
}

/** Shared path for Run and Submit: execute, show the result, record progress. */
async function execute(mode) {
  const q = state.currentQuestion;
  if (!q || running) return;
  const sql = EditorComponent.getQueryCode().trim();
  if (!sql) {
    showToast("Write a query first", "error");
    state.editor?.focus();
    return;
  }

  localStorage.setItem(`sqlmaster_draft_${q.slug}`, sql);
  ContributeDialog.hideSolved();
  setBusy(mode, true);
  if (state.layout.testcaseCollapsed) SplitterComponent.setTestcaseCollapsed(false);
  TestcaseComponent.renderLoading("Running your query…");
  PracticeController.setMobilePane("results");

  let data = null;
  try {
    data = await Engine.executeRunRequest(q.slug, sql, q.test_cases);
  } catch (err) {
    console.error("Query execution failed:", err);
    data = { error: err.message };
  } finally {
    setBusy(mode, false);
  }

  // The learner may have moved to another question while the query ran
  const stillHere = state.currentQuestion?.slug === q.slug;
  if (stillHere) TestcaseComponent.renderResults(data, mode);

  recordAttempt(q.slug, mode);
  Activity.log(mode);
  if (mode === "submit") Storage.recordSubmission();

  const solvedNow = mode === "submit" && data.all_passed === true;
  const first = solvedNow ? markSolved(q.slug) : false;
  refreshProgress(q.slug);

  if (solvedNow && stillHere) {
    chime();
    if (first) ContributeDialog.showSolved();
  }
}

export const PracticeController = {
  setStarterTemplate(q) {
    const tables = (q.tables || []).map(t => t.table_name);
    EditorComponent.setQueryCode(`-- ${q.title}
-- Tables: ${tables.join(", ")}

SELECT
  *
FROM ${tables[0] || "table_name"};
`);
  },

  /** Submit: graded and recorded. */
  handleEditorRun() {
    return execute("submit");
  },

  /** Run: graded, but never marks the question solved. */
  handleEditorPreview() {
    return execute("run");
  },

  runTests() {
    return execute("submit");
  },

  quickRunPreview() {
    return execute("run");
  },

  setMobilePane(pane) {
    const workspace = el("split-workspace");
    if (!workspace) return;
    workspace.dataset.pane = pane;
    document.querySelectorAll(".ws-switch [data-pane]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.pane === pane);
    });
    if (pane === "code" && state.editor) setTimeout(() => state.editor.refresh(), 30);
  },

  updateShortcutHints() {
    document.querySelectorAll("[data-shortcut]").forEach(node => {
      const key = node.dataset.shortcut === "run" ? state.settings.shortcutRun : state.settings.shortcutPreview;
      node.textContent = SHORTCUT_LABELS[key] || "";
    });
  },

  initWorkspace() {
    document.querySelectorAll(".ws-switch [data-pane]").forEach(btn => {
      btn.addEventListener("click", () => PracticeController.setMobilePane(btn.dataset.pane));
    });

    el("sql-keys")?.addEventListener("pointerdown", (e) => {
      const key = e.target.closest("[data-insert]");
      if (!key) return;
      e.preventDefault(); // keep the keyboard open
      if (state.editor) {
        state.editor.replaceSelection(key.dataset.insert);
        state.editor.focus();
      }
    });

    state.on("revealResults", () => {
      if (state.layout.testcaseCollapsed) SplitterComponent.setTestcaseCollapsed(false);
    });
    state.on("engineLoading", (loading) => {
      TestcaseComponent.setLoadingMessage(loading
        ? "Starting the SQL engine. The first run downloads it, later runs are instant."
        : "Running your query…");
    });

    // A deleted draft must not be written back by the open editor
    state.on("draftsCleared", (slugs) => {
      const q = state.currentQuestion;
      if (q && slugs.includes(q.slug)) PracticeController.setStarterTemplate(q);
    });

    PracticeController.updateShortcutHints();
  }
};

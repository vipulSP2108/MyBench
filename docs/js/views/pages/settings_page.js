/**
 * Settings Page
 * Preferences, backup and restore, storage usage and data removal.
 */

import { state } from "../../models/state.js";
import { Storage } from "../../models/storage.js";
import { NavbarComponent } from "../components/navbar.js";
import { EditorComponent } from "../components/editor.js";
import { DescriptionComponent } from "../components/description.js";
import { confirmDialog } from "../components/dialog.js";
import { PracticeController } from "../../controllers/practice_controller.js";
import { el, formatBytes, formatDate, showToast } from "../../utils.js";

let pendingRestore = null;

/** Control id → key in state.settings. */
const SETTINGS = {
  "setting-font-size": "fontSize",
  "setting-autocomplete-mode": "autocompleteMode",
  "setting-auto-format": "autoFormat",
  "setting-auto-start-timer": "autoStartTimer",
  "setting-show-tags": "showTopicTags",
  "setting-attempt-trigger": "attemptTrigger",
  "setting-shortcut-run": "shortcutRun",
  "setting-shortcut-preview": "shortcutPreview"
};

const on = (id, event, handler) => el(id)?.addEventListener(event, handler);
const saveSettings = () => localStorage.setItem("sqlmaster_settings", JSON.stringify(state.settings));

function syncControls() {
  Object.entries(SETTINGS).forEach(([id, key]) => {
    const node = el(id);
    if (!node) return;
    if (node.type === "checkbox") node.checked = !!state.settings[key];
    else node.value = state.settings[key] ?? node.options[0]?.value;
  });
  const plain = el("setting-plain-mode");
  if (plain) plain.checked = state.plainMode;
  NavbarComponent.syncThemeMenu();
}

function afterChange(key) {
  if (key === "fontSize") EditorComponent.applySettingsToEditor();
  if (key === "autocompleteMode") localStorage.setItem("sqlmaster_autocomplete_mode", state.settings.autocompleteMode);
  if (key === "shortcutRun" || key === "shortcutPreview") PracticeController.updateShortcutHints();
  if (key === "showTopicTags" && state.currentQuestion) DescriptionComponent.renderQuestionDetail(state.currentQuestion);
}

/* ---------- Restore ---------- */

const listFrom = (...candidates) => candidates.find(Array.isArray) || [];

function setRestoreOpen(open) {
  const modal = el("restore-modal");
  if (modal) modal.style.display = open ? "flex" : "none";
  if (open) el("btn-apply-restore")?.focus();
}

function reviewBackup(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".json")) {
    showToast("Choose a MyBench backup (.json)", "error");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("This is not a MyBench backup");
      pendingRestore = data;
      const counts = {
        solved: listFrom(data.solved, data.summary?.solved_slugs).length,
        attempted: listFrom(data.attempted, data.summary?.attempted_slugs).length,
        starred: listFrom(data.starred, data.summary?.starred_slugs, data.summary?.starred_details).length,
        notes: Object.keys(data.notes || data.userNotes || {}).length,
        drafts: Object.keys(data.drafts || {}).length
      };
      Object.entries(counts).forEach(([name, n]) => {
        const node = el(`restore-count-${name}`);
        if (node) node.textContent = n;
      });
      el("restore-file-name").textContent = file.name;
      el("restore-file-type").textContent = data.drafts || data.backup_type === "full" ? "Full backup" : "Progress only";
      el("restore-file-date").textContent = data.exported_at ? `Exported ${formatDate(data.exported_at)}` : "Export date unknown";
      const merge = document.querySelector('input[name="restore-mode"][value="merge"]');
      if (merge) merge.checked = true;
      setRestoreOpen(true);
    } catch (err) {
      console.error("Could not read backup:", err);
      showToast(`Could not read that file: ${err.message}`, "error");
    }
  };
  reader.readAsText(file);
}

function bindRestore() {
  on("btn-trigger-import", "click", () => el("input-import-backup")?.click());
  on("input-import-backup", "change", (e) => {
    reviewBackup(e.target.files?.[0]);
    e.target.value = "";
  });
  on("btn-close-restore-modal", "click", () => setRestoreOpen(false));
  on("btn-cancel-restore", "click", () => setRestoreOpen(false));
  on("restore-modal", "click", (e) => { if (e.target.id === "restore-modal") setRestoreOpen(false); });
  on("btn-apply-restore", "click", () => {
    if (!pendingRestore) return;
    const mode = document.querySelector('input[name="restore-mode"]:checked')?.value || "merge";
    Storage.applyRestoreData(pendingRestore, mode);
    setRestoreOpen(false);
  });

  // A backup can be dropped anywhere in the app
  const overlay = el("global-drag-overlay");
  const zone = el("backup-dropzone");
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
  let depth = 0;
  const show = (visible) => {
    if (overlay) overlay.style.display = visible ? "flex" : "none";
    zone?.classList.toggle("dragover", visible);
  };
  window.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    depth++;
    show(true);
  });
  window.addEventListener("dragleave", (e) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) show(false);
  });
  window.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    show(false);
    reviewBackup(e.dataTransfer.files[0]);
  });
}

/* ---------- Page ---------- */

function initNav() {
  const view = el("view-settings");
  const buttons = Array.from(document.querySelectorAll(".settings-nav button"));
  if (!view || !buttons.length) return;
  const select = (id) => buttons.forEach(b => b.classList.toggle("active", b.dataset.section === id));
  let lockedUntil = 0;

  buttons.forEach(b => b.addEventListener("click", () => {
    lockedUntil = Date.now() + 800; // keep the clicked item lit while scrolling to it
    select(b.dataset.section);
    el(b.dataset.section)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  view.addEventListener("scroll", () => {
    if (Date.now() < lockedUntil) return;
    const line = view.getBoundingClientRect().top + 120;
    const atEnd = view.scrollTop + view.clientHeight >= view.scrollHeight - 4;
    const passed = buttons.filter(b => el(b.dataset.section)?.getBoundingClientRect().top <= line);
    select((atEnd ? buttons[buttons.length - 1] : passed[passed.length - 1] || buttons[0]).dataset.section);
  }, { passive: true });
}

export const SettingsPage = {
  init() {
    initNav();
    bindRestore();

    Object.entries(SETTINGS).forEach(([id, key]) => {
      on(id, "change", (e) => {
        state.settings[key] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
        saveSettings();
        afterChange(key);
      });
    });
    on("setting-plain-mode", "change", (e) => NavbarComponent.applyCodeTheme(null, e.target.checked));
    document.querySelectorAll(".theme-card").forEach(card => {
      card.addEventListener("click", () => {
        NavbarComponent.applyTheme(card.dataset.themeVal);
        NavbarComponent.applyCodeTheme(card.dataset.codeVal);
      });
    });

    on("btn-export-full", "click", Storage.exportFullBackup);
    on("btn-export-compact", "click", Storage.exportCompactBackup);
    on("btn-export-study-guide", "click", Storage.exportStudyGuide);
    on("btn-precache-offline", "click", () => Storage.precacheAllQuestionsForOffline(true));
    on("btn-free-cache", "click", Storage.freeOfflineCache);
    on("btn-clear-drafts", "click", Storage.clearDraftsOnly);
    on("btn-factory-reset", "click", Storage.factoryResetAll);

    on("btn-reset-attempted", "click", async () => {
      const ok = await confirmDialog({ title: "Clear attempted marks?", body: "Solved questions are not affected.", confirmLabel: "Clear" });
      if (!ok) return;
      state.attemptedSlugs.clear();
      localStorage.setItem("sqlmaster_attempted", "[]");
      state.emit("storageUpdated");
      showToast("Attempted marks cleared");
    });
    on("btn-reset-progress", "click", async () => {
      const ok = await confirmDialog({
        title: "Reset your progress?",
        body: "Every question is marked as not started. Notes, drafts and saved questions are kept.",
        confirmLabel: "Reset progress",
        tone: "danger"
      });
      if (!ok) return;
      state.solvedSlugs.clear();
      state.attemptedSlugs.clear();
      ["sqlmaster_solved", "sqlmaster_attempted", "sqlmaster_total_submissions", "sqlmaster_solve_log"]
        .forEach(key => localStorage.removeItem(key));
      state.emit("storageUpdated");
      showToast("Progress reset");
    });
  },

  render() {
    syncControls();
    SettingsPage.updateStorageUsageUI();
  },

  updateStorageUsageUI() {
    const { totalBytes, quotaBytes, percentUsed, categories } = Storage.calculateStorageUsage();
    el("storage-used-text").textContent = formatBytes(totalBytes);
    ["drafts", "notes", "progress", "cache", "settings"].forEach(name => {
      const bytes = categories[name].bytes;
      el(`seg-${name}`).style.width = `${(bytes / quotaBytes) * 100}%`;
      el(`storage-${name}-size`).textContent = formatBytes(bytes);
    });
    const badge = el("storage-status-badge");
    const [tone, label] = percentUsed > 85 ? ["bad", "Nearly full"] : percentUsed > 50 ? ["warn", "Filling up"] : ["ok", "Healthy"];
    badge.className = `tag ${tone}`;
    badge.textContent = label;
  }
};

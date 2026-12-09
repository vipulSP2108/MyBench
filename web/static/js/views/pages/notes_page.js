/**
 * Library Page
 * Everything the learner collected: saved questions, notes and query drafts.
 */

import { state, isQuestionSolved, isQuestionAttempted } from "../../models/state.js";
import { draftOf } from "../../models/catalog.js";
import { DescriptionComponent } from "../components/description.js";
import { confirmDialog } from "../components/dialog.js";
import { ICONS, starIcon, statusMark } from "../components/icons.js";
import { el, escapeHTML } from "../../utils.js";

let section = null;

const EMPTY = {
  saved: ["No saved questions", "Use the star on any question to keep it here."],
  notes: ["No notes yet", "Write down your approach, or the edge case that caught you, in a question's Notes tab."],
  drafts: ["No drafts", "Queries you start writing are saved automatically and listed here."]
};

function collections() {
  const questions = state.questions;
  return {
    saved: questions.filter(q => state.starredSlugs.has(q.slug)).map(q => ({ q, text: "" })),
    notes: questions.filter(q => state.userNotes[q.slug]).map(q => ({ q, text: state.userNotes[q.slug] })),
    drafts: questions.map(q => ({ q, text: draftOf(q.slug) })).filter(item => item.text)
  };
}

function itemHTML(name, { q, text }) {
  const slug = escapeHTML(q.slug);
  const status = isQuestionSolved(q.slug) ? "solved" : isQuestionAttempted(q.slug) ? "attempted" : "";
  const preview = name === "notes" ? `<p class="library-text">${escapeHTML(text)}</p>`
    : name === "drafts" ? `<pre class="library-code">${escapeHTML(text.split("\n").slice(0, 5).join("\n"))}</pre>` : "";
  const remove = name === "saved"
    ? `<button type="button" class="icon-btn starred" data-remove="${slug}" title="Remove from saved" aria-label="Remove from saved">${starIcon(true)}</button>`
    : `<button type="button" class="icon-btn" data-remove="${slug}" title="Delete ${name === "notes" ? "note" : "draft"}" aria-label="Delete ${name === "notes" ? "note" : "draft"}">${ICONS.cross(12)}</button>`;
  return `
    <article class="library-item">
      <div class="library-head">
        ${statusMark(status)}
        <button type="button" class="library-title" data-open="${slug}">${escapeHTML(q.title)}</button>
        <span class="library-company">${escapeHTML(q.company || "General")}</span>
        <span class="diff ${q.difficulty.toLowerCase()}">${q.difficulty}</span>
        ${remove}
      </div>
      ${preview}
    </article>`;
}

async function remove(name, slug) {
  if (name === "saved") {
    state.starredSlugs.delete(slug);
    localStorage.setItem("sqlmaster_starred", JSON.stringify(Array.from(state.starredSlugs)));
    state.emit("progressUpdated");
  } else if (name === "notes") {
    await DescriptionComponent.deletePersonalNote(slug);
  } else {
    const ok = await confirmDialog({ title: "Delete this draft?", body: "The question goes back to its starter query.", confirmLabel: "Delete", tone: "danger" });
    if (!ok) return;
    localStorage.removeItem(`sqlmaster_draft_${slug}`);
    state.emit("draftsCleared", [slug]);
  }
  NotesPage.renderNotesHub();
}

export const NotesPage = {
  renderNotesHub() {
    const box = el("notes-hub-grid");
    if (!box || !state.questions.length) return;
    const all = collections();
    // First visit: open whichever section has something in it
    section ||= ["saved", "notes", "drafts"].find(name => all[name].length) || "saved";

    document.querySelectorAll(".library-tab").forEach(tab => {
      const active = tab.dataset.library === section;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-library-count]").forEach(node => {
      node.textContent = all[node.dataset.libraryCount].length;
    });

    const query = (el("notes-search-input")?.value || "").toLowerCase().trim();
    const items = all[section].filter(({ q, text }) =>
      !query || `${q.title} ${q.company || ""} ${text}`.toLowerCase().includes(query));

    if (!items.length) {
      const [title, body] = all[section].length ? ["Nothing matches", "Try a different word."] : EMPTY[section];
      box.innerHTML = `
        <div class="empty">
          <h3>${title}</h3>
          <p>${body}</p>
          ${all[section].length ? "" : `<button type="button" class="btn-md btn-secondary" id="btn-empty-notes-browse">Browse problems</button>`}
        </div>`;
      el("btn-empty-notes-browse")?.addEventListener("click", () => state.emit("switchView", "problems"));
      return;
    }

    box.innerHTML = items.map(item => itemHTML(section, item)).join("");
    box.querySelectorAll("[data-open]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.emit("navigateToQuestion", btn.dataset.open);
        if (section === "notes") setTimeout(() => DescriptionComponent.setDocTab("notes"), 60);
      });
    });
    box.querySelectorAll("[data-remove]").forEach(btn => {
      btn.addEventListener("click", () => remove(section, btn.dataset.remove));
    });
  },

  init() {
    document.querySelectorAll(".library-tab").forEach(tab => {
      tab.addEventListener("click", () => {
        section = tab.dataset.library;
        NotesPage.renderNotesHub();
      });
    });
    el("notes-search-input")?.addEventListener("input", () => NotesPage.renderNotesHub());
  }
};

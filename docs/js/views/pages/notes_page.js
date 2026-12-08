/**
 * Notes Hub Page
 * Displays a searchable grid of all personal notes recorded by the user across questions.
 */

import { state } from "../../models/state.js";
import { DescriptionComponent } from "../components/description.js";
import { el, escapeHTML } from "../../utils.js";

export const NotesPage = {
  renderNotesHub() {
    const query = (el("notes-search-input")?.value || "").toLowerCase().trim();
    const notedSlugs = Object.keys(state.userNotes);
    const hubGrid = el("notes-hub-grid");
    if (!hubGrid) return;

    const matched = notedSlugs.filter(slug => {
      const q = state.questions.find(item => item.slug === slug);
      const note = state.userNotes[slug].toLowerCase();
      const title = q ? q.title.toLowerCase() : "";
      const company = q && q.company ? q.company.toLowerCase() : "";
      return !query || note.includes(query) || title.includes(query) || company.includes(query);
    });

    if (matched.length === 0) {
      const none = notedSlugs.length === 0;
      hubGrid.innerHTML = `
        <div class="empty-state">
          <h3>${none ? "No notes yet" : "No notes match your search"}</h3>
          <p>${none ? "Open any question and use the My Notes tab to record your approach or the edge case that caught you." : "Try a different word, or clear the search box."}</p>
          ${none ? `<button type="button" id="btn-empty-notes-browse" class="btn-md btn-primary">Browse questions</button>` : ""}
        </div>`;
      el("btn-empty-notes-browse")?.addEventListener("click", () => state.emit("switchView", "home"));
      return;
    }

    hubGrid.innerHTML = matched.map(slug => {
      const q = state.questions.find(item => item.slug === slug);
      const safeSlug = escapeHTML(slug);
      return `
        <article class="note-card">
          <div class="note-card-top">
            <h2 class="note-card-title">${escapeHTML(q ? q.title : slug)}</h2>
            ${q ? `<span class="doc-diff-pill ${q.difficulty.toLowerCase()}">${q.difficulty}</span>` : ""}
          </div>
          <div class="note-card-meta">${escapeHTML(q?.company || "General")}</div>
          <p class="note-card-text">${escapeHTML(state.userNotes[slug])}</p>
          <div class="note-card-actions">
            <button type="button" class="btn-sm btn-secondary btn-delete-note-hub text-danger" data-slug="${safeSlug}">Delete</button>
            <button type="button" class="btn-sm btn-primary btn-jump-note" data-slug="${safeSlug}">Open question</button>
          </div>
        </article>`;
    }).join("");

    hubGrid.querySelectorAll(".btn-jump-note").forEach(btn => {
      btn.addEventListener("click", () => {
        state.emit("navigateToQuestion", btn.dataset.slug);
      });
    });

    hubGrid.querySelectorAll(".btn-delete-note-hub").forEach(btn => {
      btn.addEventListener("click", () => {
        DescriptionComponent.deletePersonalNote(btn.dataset.slug);
      });
    });
  }
};

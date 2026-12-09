/**
 * Problem Drawer Component
 * Handles the slide-out question list and its scope statistics.
 */

import { state, isQuestionSolved, isQuestionAttempted } from "../../models/state.js";
import { el, escapeHTML } from "../../utils.js";
import { statusMark, starIcon } from "./icons.js";

export const DrawerComponent = {
  openDrawer() {
    state.drawerOpen = true;
    const drawer = el("problem-drawer");
    const backdrop = el("drawer-backdrop");
    if (drawer) drawer.classList.add("open");
    if (backdrop) backdrop.classList.add("open");
    const searchInput = el("search-input");
    if (searchInput) setTimeout(() => searchInput.focus(), 150);
  },

  closeDrawer() {
    state.drawerOpen = false;
    const drawer = el("problem-drawer");
    const backdrop = el("drawer-backdrop");
    if (drawer) drawer.classList.remove("open");
    if (backdrop) backdrop.classList.remove("open");
  },

  toggleDrawer() {
    if (state.drawerOpen) {
      DrawerComponent.closeDrawer();
    } else {
      DrawerComponent.openDrawer();
    }
  },

  updateDrawerStats(filteredList) {
    const list = filteredList || state.filteredQuestions || [];
    const totalInScope = list.length;

    let solvedInScope = 0;
    let attemptedInScope = 0;
    let unsolvedInScope = 0;

    list.forEach(q => {
      if (isQuestionSolved(q.slug)) {
        solvedInScope++;
      } else if (isQuestionAttempted(q.slug)) {
        attemptedInScope++;
      } else {
        unsolvedInScope++;
      }
    });

    const solvedCountEl = el("dstat-solved-count");
    const attemptedCountEl = el("dstat-attempted-count");
    const unsolvedCountEl = el("dstat-unsolved-count");

    if (solvedCountEl) solvedCountEl.textContent = solvedInScope;
    if (attemptedCountEl) attemptedCountEl.textContent = attemptedInScope;
    if (unsolvedCountEl) unsolvedCountEl.textContent = unsolvedInScope;

    const solvedPct = totalInScope > 0 ? (solvedInScope / totalInScope) * 100 : 0;
    const attemptedPct = totalInScope > 0 ? (attemptedInScope / totalInScope) * 100 : 0;

    const progSolved = el("dstat-progress-solved");
    const progAttempted = el("dstat-progress-attempted");

    if (progSolved) progSolved.style.width = `${solvedPct}%`;
    if (progAttempted) progAttempted.style.width = `${attemptedPct}%`;
  },

  renderQuestionList() {
    const qListEl = el("question-list");
    if (!qListEl) return;

    if (state.filteredQuestions.length === 0) {
      qListEl.innerHTML = `<div class="empty"><h3>No matches</h3><p>Clear the search or adjust the filter rules.</p></div>`;
      return;
    }

    const numberOf = new Map(state.questions.map((q, i) => [q.slug, i + 1]));
    qListEl.innerHTML = state.filteredQuestions.map(q => {
      const isActive = state.currentQuestion && state.currentQuestion.slug === q.slug;
      const status = isQuestionSolved(q.slug) ? "solved" : isQuestionAttempted(q.slug) ? "attempted" : "";
      const diff = q.difficulty.toLowerCase();
      return `
        <button type="button" class="drawer-q-item ${isActive ? "active" : ""}" data-slug="${escapeHTML(q.slug)}">
          ${statusMark(status)}
          <span class="drawer-q-main">
            <span class="drawer-q-title" title="${escapeHTML(q.title)}">${numberOf.get(q.slug)}. ${escapeHTML(q.title)}</span>
            <span class="drawer-q-meta">${escapeHTML(q.company || "General")}${state.userNotes[q.slug] ? " · note" : ""}</span>
          </span>
          ${state.starredSlugs.has(q.slug) ? `<span class="star-glyph" title="Saved">${starIcon(true, 13)}</span>` : ""}
          <span class="diff ${diff}">${escapeHTML(q.difficulty)}</span>
        </button>`;
    }).join("");

    qListEl.querySelectorAll(".drawer-q-item").forEach(item => {
      item.addEventListener("click", () => {
        state.emit("navigateToQuestion", item.dataset.slug);
        DrawerComponent.closeDrawer();
      });
    });
    qListEl.querySelector(".drawer-q-item.active")?.scrollIntoView({ block: "nearest" });
  }
};

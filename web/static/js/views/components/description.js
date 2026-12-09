/**
 * Problem Description Component
 * Statement, schema and sample data, hint, related questions, attribution,
 * the gated reference solution and the personal note.
 */

import { state, isQuestionSolved, isQuestionAttempted } from "../../models/state.js";
import { questionNumber, relatedQuestions, topicsOf } from "../../models/catalog.js";
import { loadCommunity } from "../../models/community.js";
import { REPO_URL } from "../../models/contribute.js";
import { el, escapeHTML, formatDate, showToast } from "../../utils.js";
import { gridHTML } from "./grid.js";
import { starIcon } from "./icons.js";
import { confirmDialog } from "./dialog.js";

/** Slugs whose solution the user asked to see during this visit. */
const revealed = new Set();
let renderedSlug = null;

/** Concepts are read from the reference query itself, so they are always accurate. */
const CONCEPTS = [
  [/\bwith\b[\s\S]*?\bas\s*\(/i, "Common table expression", "Names an intermediate result so the main query stays readable."],
  [/\bover\s*\(/i, "Window function", "Ranks or aggregates across related rows without collapsing them."],
  [/\bleft\s+(outer\s+)?join\b/i, "Left join", "Keeps every row on the left even when nothing matches on the right."],
  [/\bjoin\b/i, "Join", "Combines rows from two tables on a matching condition."],
  [/\bgroup\s+by\b/i, "Grouping", "Collapses rows to one per group so they can be aggregated."],
  [/\bhaving\b/i, "HAVING", "Filters groups after aggregation, where WHERE filters rows before it."],
  [/\bcase\b[\s\S]*?\bwhen\b/i, "CASE expression", "Picks a value per row, often inside an aggregate."],
  [/\b(datediff|date_format|date_sub|date_add|timestampdiff|year|month|extract)\s*\(/i, "Date functions", "Compares or buckets dates and timestamps."],
  [/\bdistinct\b/i, "DISTINCT", "Removes duplicates before counting or returning rows."],
  [/\bunion\b/i, "UNION", "Stacks the results of two queries."],
  [/\b(in|exists)\s*\(\s*select\b/i, "Subquery", "Filters using the result of another query."],
  [/\blimit\b/i, "LIMIT", "Keeps only the first rows after ordering."]
];

function inline(text) {
  return escapeHTML(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
}

function highlightSQL(target, sql) {
  if (window.CodeMirror?.runMode) {
    window.CodeMirror.runMode(sql, "text/x-mysql", target);
  } else {
    target.textContent = sql;
  }
}

function renderAttribution(slug) {
  const line = el("problem-attribution");
  if (!line) return;
  line.textContent = "Open-source question.";
  loadCommunity().then(data => {
    const info = data?.questions?.[slug];
    if (!info || state.currentQuestion?.slug !== slug) return;
    const names = list => list.map(n => `<strong>${escapeHTML(n)}</strong>`).join(", ");
    const authors = names([info.added_by, ...(info.co_authors || [])]);
    const improved = info.modifiers?.length ? ` · improved by ${names(info.modifiers)}` : "";
    const changed = info.version > 1 ? ` · v${info.version}, changed ${formatDate(info.modified)}` : "";
    const prs = (info.prs || []).map(n =>
      `<a href="${REPO_URL}/pull/${n}" target="_blank" rel="noopener">#${n}</a>`).join(" ");
    line.innerHTML = `Added by ${authors}${improved}${changed}${prs ? ` · ${prs}` : ""} ·
      <a href="${REPO_URL}/commits/main/questions/${encodeURIComponent(slug)}.json" target="_blank" rel="noopener">history</a>`;
  });
}

export const DescriptionComponent = {
  applySolutionGate(slug) {
    const open = isQuestionSolved(slug) || revealed.has(slug);
    const gate = el("editorial-gate");
    const solution = el("editorial-solution");
    if (gate) gate.hidden = open;
    if (solution) solution.hidden = !open;
    const btn = el("btn-reveal-solution");
    if (btn) btn.onclick = () => {
      revealed.add(slug);
      DescriptionComponent.applySolutionGate(slug);
    };
  },

  formatTextToParagraphs(text) {
    if (!text) return "";
    return text.split(/\n\s*\n/).filter(Boolean).map(block => {
      const lines = block.trim().split("\n");
      if (lines.every(l => /^\s*([-*]|\d+\.)\s+/.test(l))) {
        return `<ul>${lines.map(l => `<li>${inline(l.replace(/^\s*([-*]|\d+\.)\s+/, ""))}</li>`).join("")}</ul>`;
      }
      return `<p>${inline(block.trim())}</p>`;
    }).join("");
  },

  renderTables(q) {
    const container = el("problem-tables-container");
    if (!container) return;
    container.innerHTML = (q.tables || []).map(tbl => {
      const rows = q.sample_data?.[tbl.table_name] || [];
      const types = Object.fromEntries(tbl.columns.map(c => [c.column_name, c.data_type]));
      return `
        <figure class="q-table">
          <figcaption><code>${escapeHTML(tbl.table_name)}</code><span>${rows.length} sample row${rows.length === 1 ? "" : "s"}</span></figcaption>
          ${gridHTML(rows, { columns: tbl.columns.map(c => c.column_name), types })}
        </figure>`;
    }).join("");
  },

  renderQuestionDetail(q) {
    const number = questionNumber(q.slug);
    const changed = renderedSlug !== q.slug;
    renderedSlug = q.slug;

    const titleEl = el("problem-title");
    if (titleEl) titleEl.textContent = `${number ? `${number}. ` : ""}${q.title}`;
    const counter = el("bottom-q-counter");
    if (counter) counter.textContent = `${number || 1} / ${state.questions.length || 100}`;

    const status = el("problem-status-badge");
    if (status) {
      const solved = isQuestionSolved(q.slug);
      const attempted = isQuestionAttempted(q.slug);
      status.hidden = !solved && !attempted;
      status.className = `tag ${solved ? "ok" : "warn"}`;
      status.textContent = solved ? "Solved" : "Attempted";
    }

    const diff = el("problem-diff-pill");
    if (diff) {
      diff.className = `diff ${q.difficulty.toLowerCase()}`;
      diff.textContent = q.difficulty;
    }
    const company = el("problem-company-pill");
    if (company) {
      company.hidden = false;
      company.textContent = q.company || "General";
    }
    const extra = el("problem-extra-tags");
    if (extra) {
      extra.innerHTML = state.settings.showTopicTags
        ? topicsOf(q).map(t => `<span class="tag accent">${escapeHTML(t.label)}</span>`).join("")
        : "";
    }

    const star = el("btn-star-question");
    if (star) {
      const saved = state.starredSlugs.has(q.slug);
      star.classList.toggle("starred", saved);
      star.innerHTML = starIcon(saved);
      star.title = saved ? "Saved. Click to remove" : "Save question";
      star.setAttribute("aria-pressed", String(saved));
    }

    const desc = el("problem-description");
    if (desc) desc.innerHTML = DescriptionComponent.formatTextToParagraphs(q.question);

    DescriptionComponent.renderTables(q);

    const output = el("problem-sample-output");
    if (output) output.innerHTML = gridHTML(q.expected_output);
    const order = el("problem-order-note");
    if (order) order.textContent = q.order_sensitive === true ? "row order matters" : "any row order";

    const notesSection = el("notes-section");
    const notes = el("problem-notes");
    if (notesSection && notes) {
      notesSection.style.display = q.notes?.length ? "block" : "none";
      notes.innerHTML = (q.notes || []).map(n => `<p>${inline(n)}</p>`).join("");
    }

    const hint = el("problem-hint");
    if (hint) {
      const topics = topicsOf(q);
      hint.hidden = topics.length === 0;
      if (changed) hint.open = false;
      el("problem-hint-body").innerHTML = `<p>Think about ${topics.map(t => `<strong>${escapeHTML(t.label.toLowerCase())}</strong>`).join(", ")}.</p>`;
    }

    const related = el("problem-related");
    if (related) {
      const list = relatedQuestions(q);
      related.hidden = list.length === 0;
      el("problem-related-list").innerHTML = list.map(r => `
        <button type="button" data-slug="${escapeHTML(r.slug)}">
          <span>${escapeHTML(r.title)}</span>
          <span class="diff ${r.difficulty.toLowerCase()}">${escapeHTML(r.difficulty)}</span>
        </button>`).join("");
      related.querySelectorAll("[data-slug]").forEach(btn => {
        btn.addEventListener("click", () => state.emit("navigateToQuestion", btn.dataset.slug));
      });
    }

    DescriptionComponent.applySolutionGate(q.slug);

    const code = el("reference-sql-code");
    if (code) highlightSQL(code, q.reference_sql || "-- Solution not available.");

    const approach = el("editorial-approach-content");
    if (approach) {
      const used = CONCEPTS.filter(([re]) => re.test(q.reference_sql || ""));
      // "Left join" already covers the more general "Join"
      const labels = used.map(c => c[1]);
      const shown = used.filter(c => !(c[1] === "Join" && labels.includes("Left join")));
      approach.innerHTML = shown.length ? `
        <h2 class="q-section">What the query uses</h2>
        <dl class="concept-list">${shown.map(([, name, why]) => `<div><dt>${name}</dt><dd>${why}</dd></div>`).join("")}</dl>
        <p class="card-note">Several queries can be correct. If yours was rejected and you think it is right, use "Improve this question".</p>` : "";
    }

    if (changed) {
      renderAttribution(q.slug);
      const pane = el("subpage-desc");
      if (pane) pane.scrollTop = 0;
    }
  },

  setDocTab(tabName) {
    state.activeDocTab = tabName;
    [["desc", "subpage-desc"], ["editorial", "subpage-editorial"], ["notes", "subpage-notes"]].forEach(([tab, paneId]) => {
      const button = el(`tab-doc-${tab}`);
      if (button) button.classList.toggle("active", tab === tabName);
      const pane = el(paneId);
      if (pane) pane.style.display = tab === tabName ? "" : "none";
    });
    if (tabName === "notes") el("user-note-input")?.focus({ preventScroll: true });
    state.emit("syncRailTab");
  },

  loadPersonalNote(slug) {
    const note = state.userNotes[slug] || "";
    const input = el("user-note-input");
    const delBtn = el("btn-delete-note");
    const saveStatus = el("note-save-status");
    if (input) input.value = note;
    if (delBtn) delBtn.style.display = note ? "inline-flex" : "none";
    if (saveStatus) saveStatus.textContent = "";
  },

  savePersonalNote() {
    if (!state.currentQuestion) return;
    const slug = state.currentQuestion.slug;
    const input = el("user-note-input");
    if (!input) return;
    const note = input.value.trim();

    if (note) state.userNotes[slug] = note;
    else delete state.userNotes[slug];
    localStorage.setItem("sqlmaster_user_notes", JSON.stringify(state.userNotes));

    const delBtn = el("btn-delete-note");
    if (delBtn) delBtn.style.display = note ? "inline-flex" : "none";
    const saveStatus = el("note-save-status");
    if (saveStatus) {
      saveStatus.textContent = note ? "Saved" : "";
      setTimeout(() => { saveStatus.textContent = ""; }, 2000);
    }
    DescriptionComponent.updateNotesCountBadge();
    state.emit("notesUpdated");
  },

  async deletePersonalNote(slug) {
    slug = slug || state.currentQuestion?.slug;
    if (!slug) return;
    const ok = await confirmDialog({ title: "Delete this note?", body: "This can't be undone.", confirmLabel: "Delete", tone: "danger" });
    if (!ok) return;

    delete state.userNotes[slug];
    localStorage.setItem("sqlmaster_user_notes", JSON.stringify(state.userNotes));
    if (state.currentQuestion?.slug === slug) DescriptionComponent.loadPersonalNote(slug);
    DescriptionComponent.updateNotesCountBadge();
    state.emit("notesUpdated");
    showToast("Note deleted");
  },

  updateNotesCountBadge() {
    const count = Object.keys(state.userNotes).length;
    const badge = el("notes-badge-count");
    if (badge) {
      badge.textContent = count;
      badge.hidden = count === 0;
    }
  }
};

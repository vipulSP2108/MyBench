/**
 * Problems Page
 * Browse the whole question bank with faceted filters, search and sorting.
 */

import { state, isQuestionSolved, isQuestionAttempted } from "../../models/state.js";
import { TOPICS, DIFF_RANK, topicsOf, topicStats } from "../../models/catalog.js";
import { el, escapeHTML, showToast } from "../../utils.js";
import { ICONS, starIcon, statusMark } from "../components/icons.js";
import { loadCommunity } from "../../models/community.js";

// Who wrote each question, from data/community.json (arrives after first paint)
let credit = {};

const statusOf = (slug) => isQuestionSolved(slug) ? "solved" : isQuestionAttempted(slug) ? "attempted" : "unsolved";
const STATUS_LABEL = { solved: "Solved", attempted: "Attempted", unsolved: "Not started" };

function matches(q, exclude = null) {
  const f = state.browse;
  if (f.segment === "starred" && !state.starredSlugs.has(q.slug)) return false;
  if (f.segment === "notes" && !state.userNotes[q.slug]) return false;

  const checks = [];
  if (exclude !== "status" && f.status.size) checks.push(f.status.has(statusOf(q.slug)));
  if (exclude !== "diff" && f.diff.size) checks.push(f.diff.has(q.difficulty.toLowerCase()));
  if (exclude !== "company" && f.company !== "all") checks.push(q.company === f.company);
  if (checks.length && !(f.match === "any" ? checks.some(Boolean) : checks.every(Boolean))) return false;

  if (exclude !== "tag" && f.tag && !topicsOf(q).some(t => t.id === f.tag)) return false;

  const query = f.search.toLowerCase().trim();
  if (!query) return true;
  const info = credit[q.slug] || {};
  return [q.title, q.slug, q.company, info.added_by, ...(info.co_authors || []), ...(info.modifiers || []),
    ...(q.tags || []), ...topicsOf(q).map(t => t.label)]
    .some(value => value && value.toLowerCase().includes(query));
}

const poolFor = (exclude) => state.questions.filter(q => matches(q, exclude));

function results() {
  const list = state.questions.filter(matches);
  const rank = q => DIFF_RANK[q.difficulty.toLowerCase()] || 2;
  const sorters = {
    "difficulty-asc": (a, b) => rank(a) - rank(b),
    "difficulty-desc": (a, b) => rank(b) - rank(a),
    title: (a, b) => a.title.localeCompare(b.title),
    company: (a, b) => (a.company || "").localeCompare(b.company || "") || a.title.localeCompare(b.title),
    unsolved: (a, b) => Number(isQuestionSolved(a.slug)) - Number(isQuestionSolved(b.slug)),
    // Questions whose statement, data or answer changed most recently
    recent: (a, b) => (credit[b.slug]?.modified || "").localeCompare(credit[a.slug]?.modified || ""),
    version: (a, b) => (credit[b.slug]?.version || 1) - (credit[a.slug]?.version || 1) || (credit[b.slug]?.modified || "").localeCompare(credit[a.slug]?.modified || ""),
    author: (a, b) => (credit[a.slug]?.added_by || "").localeCompare(credit[b.slug]?.added_by || "") || a.title.localeCompare(b.title)
  };
  const sorter = sorters[state.browse.sort];
  return sorter ? list.sort(sorter) : list;
}

function renderFacets() {
  const statusPool = poolFor("status");
  const diffPool = poolFor("diff");
  document.querySelectorAll("[data-count]").forEach(node => {
    const [group, value] = node.dataset.count.split("-");
    node.textContent = group === "status"
      ? statusPool.filter(q => statusOf(q.slug) === value).length
      : diffPool.filter(q => q.difficulty.toLowerCase() === value).length;
  });

  document.querySelectorAll(".filter-cb-status").forEach(cb => { cb.checked = state.browse.status.has(cb.value); });
  document.querySelectorAll(".filter-cb-diff").forEach(cb => { cb.checked = state.browse.diff.has(cb.value); });
  document.querySelectorAll(".seg-btn").forEach(b => b.classList.toggle("active", b.dataset.segment === state.browse.segment));
  document.querySelectorAll(".home-match-btn").forEach(b => {
    const on = b.dataset.match === state.browse.match;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
  const toggle = el("btn-topics-toggle");
  if (toggle) toggle.checked = state.showTopics;
  const search = el("home-sheet-search");
  if (search && search.value !== state.browse.search) search.value = state.browse.search;
  const sort = el("home-sort");
  if (sort) sort.value = state.browse.sort;

  const topics = el("problems-topics");
  if (topics) {
    const topicPool = poolFor("tag");
    topics.innerHTML = topicStats().map(t => {
      const n = topicPool.filter(q => (q.tags || []).some(tag => t.tags.includes(tag))).length;
      return `
      <button type="button" class="facet-chip ${state.browse.tag === t.id ? "active" : ""}" data-topic="${t.id}" aria-pressed="${state.browse.tag === t.id}">
        ${escapeHTML(t.label)} <em>${n}</em>
      </button>`;
    }).join("");
  }
  renderCompanies();
}

function renderCompanies() {
  const box = el("menu-company-list");
  if (!box) return;
  const companyPool = poolFor("company");
  const allCompanies = new Set();
  state.questions.forEach(q => { if (q.company) allCompanies.add(q.company); });
  const counts = {};
  companyPool.forEach(q => { if (q.company) counts[q.company] = (counts[q.company] || 0) + 1; });
  const query = (el("menu-search-companies")?.value || "").toLowerCase().trim();
  const names = Array.from(allCompanies)
    .filter(c => !query || c.toLowerCase().includes(query))
    .sort((a, b) => (counts[b] || 0) - (counts[a] || 0) || a.localeCompare(b));

  const option = (value, label, n) => `
    <label class="facet">
      <input type="radio" name="company-filter" value="${escapeHTML(value)}" ${state.browse.company === value ? "checked" : ""}>
      <span>${escapeHTML(label)}</span><em>${n}</em>
    </label>`;
  box.innerHTML = (query ? "" : option("all", "Any company", companyPool.length)) +
    (names.length ? names.map(c => option(c, c, counts[c] || 0)).join("") : `<p class="card-note">No company matches.</p>`);
}

function renderChips() {
  const row = el("home-filter-tags-row");
  if (!row) return;
  const f = state.browse;
  const chips = [];
  f.status.forEach(v => chips.push(["status", v, STATUS_LABEL[v]]));
  f.diff.forEach(v => chips.push(["diff", v, v.charAt(0).toUpperCase() + v.slice(1)]));
  if (f.company !== "all") chips.push(["company", f.company, f.company]);
  if (f.tag) chips.push(["tag", f.tag, TOPICS.find(t => t.id === f.tag)?.label || f.tag]);

  const badge = el("filters-count");
  if (badge) {
    badge.textContent = chips.length;
    badge.hidden = chips.length === 0;
  }
  // All / Any only changes the results once two kinds of filter are combined
  const groups = [f.status.size > 0, f.diff.size > 0, f.company !== "all"].filter(Boolean).length;
  const help = el("home-match-help");
  if (help) help.textContent = groups < 2
    ? "Applies when you combine status, difficulty or company."
    : f.match === "any" ? "Showing problems that fit at least one." : "Showing problems that fit every one.";

  row.hidden = chips.length === 0;
  row.innerHTML = chips.map(([type, value, label]) => `
    <span class="filter-chip">${escapeHTML(label)}
      <button type="button" data-type="${type}" data-val="${escapeHTML(value)}" aria-label="Remove ${escapeHTML(label)}">${ICONS.cross(10)}</button>
    </span>`).join("") + (chips.length ? `<button type="button" class="btn-link" data-type="all">Clear all</button>` : "");
}

function renderList() {
  const list = el("home-problems-tbody");
  if (!list) return;
  const filtered = results();
  const numbers = new Map(state.questions.map((q, i) => [q.slug, i + 1]));

  const counter = el("home-sheet-counter");
  if (counter) counter.textContent = `${filtered.length} problem${filtered.length === 1 ? "" : "s"}`;
  const empty = el("home-problems-empty");
  if (empty) empty.hidden = filtered.length > 0;
  list.hidden = filtered.length === 0;

  list.innerHTML = filtered.map(q => {
    const status = statusOf(q.slug);
    const saved = state.starredSlugs.has(q.slug);
    const note = state.userNotes[q.slug];
    const slug = escapeHTML(q.slug);
    return `
      <li class="problem-row" data-slug="${slug}">
        ${statusMark(status === "unsolved" ? "" : status)}
        <span class="problem-num">${numbers.get(q.slug)}</span>
        <span class="problem-main">
          <button type="button" class="problem-name" data-slug="${slug}">${escapeHTML(q.title)}</button>
          ${state.showTopics ? `<span class="problem-topics">${topicsOf(q).slice(0, 3).map(t => escapeHTML(t.label)).join(" · ")}</span>` : ""}
        </span>
        <span class="problem-company">${escapeHTML(q.company || "General")}</span>
        <span class="diff ${q.difficulty.toLowerCase()}">${escapeHTML(q.difficulty)}</span>
        <button type="button" class="icon-btn row-note ${note ? "has-note" : ""}" data-slug="${slug}" title="${note ? `Note: ${escapeHTML(note.slice(0, 60))}` : "Add a note"}" aria-label="${note ? "Open note" : "Add a note"}">${ICONS.note(14)}</button>
        <button type="button" class="icon-btn row-star ${saved ? "starred" : ""}" data-slug="${slug}" title="${saved ? "Remove from saved" : "Save"}" aria-label="${saved ? "Remove from saved" : "Save"}" aria-pressed="${saved}">${starIcon(saved)}</button>
      </li>`;
  }).join("");
}

function update() {
  renderFacets();
  renderChips();
  renderList();
}

/** New results start from the first row; the list keeps its own scroll position. */
function listToTop() {
  const list = el("home-problems-tbody");
  if (list) list.scrollTop = 0;
}

function refilter() {
  update();
  listToTop();
}

function setFiltersOpen(open) {
  el("view-problems")?.classList.toggle("filters-open", open);
}

export const ProblemsPage = {
  render() {
    if (state.questions.length) update();
    loadCommunity().then(data => {
      if (!data?.questions || credit === data.questions) return;
      credit = data.questions;
      if (state.questions.length) update();
    });
  },

  reset() {
    Object.assign(state.browse, { segment: "all", company: "all", search: "", tag: null, match: "all" });
    state.browse.status.clear();
    state.browse.diff.clear();
    const companySearch = el("menu-search-companies");
    if (companySearch) companySearch.value = "";
    refilter();
  },

  /** Entry point from the home page and progress page topic lists. */
  showTopic(id) {
    ProblemsPage.reset();
    state.browse.tag = id;
    refilter();
  },

  init() {
    const toggleSet = (set, value, on) => { if (on) set.add(value); else set.delete(value); };

    el("problems-filters")?.addEventListener("change", (e) => {
      const input = e.target;
      if (input.classList.contains("filter-cb-status")) toggleSet(state.browse.status, input.value, input.checked);
      else if (input.classList.contains("filter-cb-diff")) toggleSet(state.browse.diff, input.value, input.checked);
      else if (input.name === "company-filter") state.browse.company = input.value;
      else if (input.id === "btn-topics-toggle") {
        state.showTopics = input.checked;
        try { localStorage.setItem("sqlmaster_show_topics", String(state.showTopics)); } catch (err) {}
      } else return;
      if (input.id === "btn-topics-toggle") update();
      else refilter();
    });

    el("problems-topics")?.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-topic]");
      if (!chip) return;
      state.browse.tag = state.browse.tag === chip.dataset.topic ? null : chip.dataset.topic;
      refilter();
    });

    el("menu-search-companies")?.addEventListener("input", renderCompanies);

    el("home-sheet-search")?.addEventListener("input", (e) => {
      state.browse.search = e.target.value;
      renderFacets();
      renderList();
      listToTop();
    });

    el("home-sort")?.addEventListener("change", (e) => {
      state.browse.sort = e.target.value;
      try { localStorage.setItem("sqlmaster_home_sort", state.browse.sort); } catch (err) {}
      renderList();
      listToTop();
    });

    document.querySelectorAll(".seg-btn").forEach(btn => btn.addEventListener("click", () => {
      state.browse.segment = btn.dataset.segment;
      refilter();
    }));

    document.querySelectorAll(".home-match-btn").forEach(btn => btn.addEventListener("click", () => {
      state.browse.match = btn.dataset.match;
      refilter();
    }));

    el("home-filter-tags-row")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-type]");
      if (!btn) return;
      const { type, val } = btn.dataset;
      if (type === "all") return ProblemsPage.reset();
      if (type === "status") state.browse.status.delete(val);
      else if (type === "diff") state.browse.diff.delete(val);
      else if (type === "company") state.browse.company = "all";
      else if (type === "tag") state.browse.tag = null;
      refilter();
    });

    el("home-problems-tbody")?.addEventListener("click", (e) => {
      const row = e.target.closest(".problem-row[data-slug]");
      if (!row) return;
      const slug = row.dataset.slug;
      if (e.target.closest(".row-star")) {
        if (state.starredSlugs.has(slug)) state.starredSlugs.delete(slug);
        else state.starredSlugs.add(slug);
        localStorage.setItem("sqlmaster_starred", JSON.stringify(Array.from(state.starredSlugs)));
        showToast(state.starredSlugs.has(slug) ? "Saved to your library" : "Removed from saved");
        if (state.browse.segment === "starred") renderFacets();
        renderList();
        return;
      }
      state.emit("navigateToQuestion", slug);
      if (e.target.closest(".row-note")) state.emit("setDocTab", "notes");
    });

    el("btn-reset-home-filters")?.addEventListener("click", () => ProblemsPage.reset());
    el("btn-pick-randomly")?.addEventListener("click", () => {
      const list = results();
      if (list.length) state.emit("navigateToQuestion", list[Math.floor(Math.random() * list.length)].slug);
      else showToast("No problems match these filters");
    });

    el("btn-filters-open")?.addEventListener("click", () => setFiltersOpen(true));
    el("btn-filters-close")?.addEventListener("click", () => setFiltersOpen(false));
    el("filters-scrim")?.addEventListener("click", () => setFiltersOpen(false));

    // "/" jumps to the problem search
    window.addEventListener("keydown", (e) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || state.currentView !== "problems") return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      el("home-sheet-search")?.focus();
    });
  }
};

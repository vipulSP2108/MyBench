/**
 * Progress Page
 * Activity over the year, coverage by topic, difficulty and company,
 * suggested next questions and the history of solved ones.
 */

import { state } from "../../models/state.js";
import { Activity, dayKey } from "../../models/activity.js";
import { continueTarget, topicStats, DIFF_RANK } from "../../models/catalog.js";
import { el, escapeHTML, formatDate } from "../../utils.js";

const HISTORY_PREVIEW = 8;
let showAllHistory = false;

const pct = (part, whole) => whole ? Math.round((part / whole) * 100) : 0;

const barRow = ({ label, done, total, cls = "", attrs = "" }) => {
  const tag = attrs ? "button" : "div";
  return `
    <${tag} class="bar-row" ${attrs ? `type="button" ${attrs}` : ""}>
      <span class="${["easy", "medium", "hard"].includes(cls) ? `diff ${cls}` : ""}">${escapeHTML(label)}</span>
      <span class="meter"><i class="${cls}" style="width:${pct(done, total)}%"></i></span>
      <span class="num">${done}/${total}</span>
    </${tag}>`;
};

function renderStats(solved, total, attempted) {
  el("ins-stats").innerHTML = [
    [`${solved}<small>/${total}</small>`, "Solved", `${pct(solved, total)}% of the bank`],
    [attempted, "In progress", "Tried, not solved yet"],
    [Activity.currentStreak(), "Day streak", `Best: ${Activity.longestStreak()}`],
    [Activity.solvesInLastDays(7), "Solved this week", "Last 7 days"]
  ].map(([value, label, hint]) => `<div class="stat"><span>${label}</span><b>${value}</b><small>${hint}</small></div>`).join("");
}

/** 52 week columns (Sunday first), ending with the current week. */
function renderHeatmap() {
  const data = Activity.all();
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - today.getDay() - 51 * 7);

  let cells = "";
  let months = "";
  let lastMonth = -1;
  let activeDays = 0;
  for (let week = 0; week < 52; week++) {
    const first = new Date(start);
    first.setDate(start.getDate() + week * 7);
    const month = first.getMonth();
    // Skip the label on a partial first month so two labels never collide
    const label = month !== lastMonth && (week > 0 || first.getDate() <= 14);
    months += `<span>${label ? first.toLocaleDateString(undefined, { month: "short" }) : ""}</span>`;
    lastMonth = month;

    for (let day = 0; day < 7; day++) {
      const date = new Date(first);
      date.setDate(first.getDate() + day);
      if (date > today) { cells += `<i class="future"></i>`; continue; }
      const entry = data[dayKey(date)];
      const n = entry ? entry.runs + entry.submits + entry.solves : 0;
      if (n) activeDays++;
      const level = n === 0 ? "" : n < 4 ? "l1" : n < 10 ? "l2" : "l3";
      cells += `<i class="${level}" title="${formatDate(date)}: ${n} action${n === 1 ? "" : "s"}"></i>`;
    }
  }

  el("ins-months").innerHTML = months;
  const heat = el("ins-heat");
  heat.innerHTML = cells;
  const summary = activeDays
    ? `Practiced on ${activeDays} day${activeDays === 1 ? "" : "s"} in the last year.`
    : "No practice recorded yet. Running a query counts.";
  heat.setAttribute("aria-label", summary);
  el("ins-heat-note").textContent = summary;
  const scroller = el("ins-heat-scroll");
  scroller.scrollLeft = scroller.scrollWidth; // newest weeks first on narrow screens
}

function renderCoverage() {
  const topics = topicStats().sort((a, b) => a.pct - b.pct || b.total - a.total);
  el("ins-topics").innerHTML = topics.map(t =>
    barRow({ label: t.label, done: t.solved, total: t.total, attrs: `data-topic="${t.id}" title="Browse ${escapeHTML(t.label.toLowerCase())} problems"` })).join("");
  el("ins-topics").querySelectorAll("[data-topic]").forEach(row => {
    row.addEventListener("click", () => state.emit("browseTopic", row.dataset.topic));
  });

  el("ins-diff").innerHTML = ["Easy", "Medium", "Hard"].map(level => {
    const all = state.questions.filter(q => q.difficulty === level);
    return barRow({ label: level, done: all.filter(q => state.solvedSlugs.has(q.slug)).length, total: all.length, cls: level.toLowerCase() });
  }).join("");

  const companies = {};
  state.questions.forEach(q => {
    const name = q.company || "General";
    companies[name] ||= { total: 0, done: 0 };
    companies[name].total++;
    if (state.solvedSlugs.has(q.slug)) companies[name].done++;
  });
  el("ins-companies").innerHTML = Object.entries(companies)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 6)
    .map(([label, v]) => barRow({ label, ...v })).join("");
}

/** The easiest unsolved question in each of the weakest topics. */
function renderSuggestions() {
  const picks = [];
  const topics = topicStats().filter(t => t.solved < t.total).sort((a, b) => a.pct - b.pct);
  for (const topic of topics) {
    const question = topic.questions
      .filter(q => !state.solvedSlugs.has(q.slug) && !picks.some(p => p.question.slug === q.slug))
      .sort((a, b) => DIFF_RANK[a.difficulty.toLowerCase()] - DIFF_RANK[b.difficulty.toLowerCase()])[0];
    if (question) picks.push({ question, topic });
    if (picks.length === 3) break;
  }
  const box = el("ins-next");
  box.innerHTML = picks.length ? picks.map(({ question, topic }) => `
    <button type="button" class="next-card" data-slug="${escapeHTML(question.slug)}">
      <span class="eyebrow">${escapeHTML(topic.label)}</span>
      <span class="next-title">${escapeHTML(question.title)}</span>
      <span class="next-meta"><span class="diff ${question.difficulty.toLowerCase()}">${question.difficulty}</span><span>${topic.solved} of ${topic.total} solved</span></span>
    </button>`).join("")
    : `<p class="card-note">Everything is solved.</p>`;
  box.querySelectorAll("[data-slug]").forEach(btn => {
    btn.addEventListener("click", () => state.emit("navigateToQuestion", btn.dataset.slug));
  });
}

function renderHistory() {
  let log = {};
  try { log = JSON.parse(localStorage.getItem("sqlmaster_solve_log") || "{}"); } catch (e) {}
  const solved = state.questions
    .filter(q => state.solvedSlugs.has(q.slug))
    .sort((a, b) => (log[b.slug] || "").localeCompare(log[a.slug] || ""));

  el("ins-history-count").textContent = solved.length ? `${solved.length} question${solved.length === 1 ? "" : "s"}` : "";
  const box = el("ins-history");
  if (!solved.length) {
    box.innerHTML = `<div class="empty"><h3>Nothing solved yet</h3><p>Submit a correct query and it is listed here with the date.</p></div>`;
    return;
  }
  const shown = showAllHistory ? solved : solved.slice(0, HISTORY_PREVIEW);
  box.innerHTML = `
    <ul class="history-list">
      ${shown.map(q => `
        <li><button type="button" data-slug="${escapeHTML(q.slug)}">
          <span>${escapeHTML(q.title)}</span>
          <span class="diff ${q.difficulty.toLowerCase()}">${q.difficulty}</span>
          <time>${log[q.slug] ? formatDate(log[q.slug]) : ""}</time>
        </button></li>`).join("")}
    </ul>
    ${solved.length > HISTORY_PREVIEW ? `<button type="button" class="btn-link" id="ins-history-toggle">${showAllHistory ? "Show fewer" : `Show all ${solved.length}`}</button>` : ""}`;
  box.querySelectorAll("[data-slug]").forEach(btn => {
    btn.addEventListener("click", () => state.emit("navigateToQuestion", btn.dataset.slug));
  });
  el("ins-history-toggle")?.addEventListener("click", () => {
    showAllHistory = !showAllHistory;
    renderHistory();
  });
}

export const InsightsPage = {
  render() {
    const questions = state.questions;
    if (!questions.length) return;
    const total = questions.length;
    const solved = questions.filter(q => state.solvedSlugs.has(q.slug)).length;
    const attempted = questions.filter(q => !state.solvedSlugs.has(q.slug) && state.attemptedSlugs.has(q.slug)).length;

    el("ins-sub").textContent = solved === 0
      ? "Solve your first question and this page fills in."
      : `${solved} of ${total} solved, ${total - solved} to go.`;
    el("ins-continue").onclick = () => {
      const target = continueTarget();
      if (target) state.emit("navigateToQuestion", target.slug);
    };

    renderStats(solved, total, attempted);
    renderHeatmap();
    renderCoverage();
    renderSuggestions();
    renderHistory();
  }
};

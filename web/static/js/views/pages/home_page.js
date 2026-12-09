/**
 * Home Page
 * A short introduction for first-time visitors; for everyone else, what to do
 * next, topic progress and what changed in the open question bank.
 */

import { state, isQuestionSolved } from "../../models/state.js";
import { Activity, dayKey } from "../../models/activity.js";
import { continueTarget, dailyChallenge, draftOf, recommendation, topicStats } from "../../models/catalog.js";
import { loadCommunity } from "../../models/community.js";
import { el, escapeHTML, formatDate } from "../../utils.js";
import { ICONS } from "../components/icons.js";

const set = (id, value) => { const n = el(id); if (n) n.textContent = value; };

function isNewVisitor() {
  return state.solvedSlugs.size === 0 && state.attemptedSlugs.size === 0 && Object.keys(Activity.all()).length === 0;
}

function renderHeader() {
  const fresh = isNewVisitor();
  const intro = el("home-intro");
  const welcome = el("home-welcome");
  if (intro) intro.hidden = !fresh;
  if (welcome) welcome.hidden = fresh;
  document.querySelectorAll(".home-total").forEach(n => { n.textContent = state.questions.length; });
  if (fresh) return;

  const hour = new Date().getHours();
  const greet = hour < 5 ? "Late night practice" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const total = state.questions.length;
  const solved = state.solvedSlugs.size;
  const streak = Activity.currentStreak();
  const left = total - solved;

  set("home-date-badge", new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }));
  set("home-greeting", greet);
  set("home-hero-sub",
    left === 0 ? "You have solved every question. Revisit saved ones, or race the timer." :
    streak > 1 ? `${streak}-day streak. Solve one today to keep it going.` :
    `${left} question${left === 1 ? "" : "s"} to go. One a day adds up quickly.`);
}

function nextCard({ label, question, note, action, extra = "" }) {
  return `
    <button type="button" class="next-card" data-slug="${escapeHTML(question.slug)}">
      <span class="eyebrow">${escapeHTML(label)}</span>
      <span class="next-title">${escapeHTML(question.title)}</span>
      <span class="next-meta">
        <span class="diff ${question.difficulty.toLowerCase()}">${escapeHTML(question.difficulty)}</span>
        <span>${escapeHTML(note)}</span>
      </span>
      ${extra}
      <span class="next-action">${escapeHTML(action)} ${ICONS.arrow(13)}</span>
    </button>`;
}

function renderNext() {
  const grid = el("home-today-grid");
  if (!grid || !state.questions.length) return;
  const cards = [];
  const used = [];

  const cont = continueTarget();
  if (cont && !isNewVisitor()) {
    const draft = (draftOf(cont.slug) || "").split("\n").filter(line => line.trim()).slice(0, 2).join("\n").slice(0, 120);
    used.push(cont.slug);
    cards.push(nextCard({
      label: draft ? "Where you left off" : "Continue",
      question: cont,
      note: cont.company || "General",
      action: draft ? "Resume query" : "Open",
      extra: draft ? `<code class="next-draft">${escapeHTML(draft)}</code>` : ""
    }));
  }

  const daily = dailyChallenge();
  if (daily && !used.includes(daily.slug)) {
    used.push(daily.slug);
    cards.push(nextCard({
      label: "Daily challenge",
      question: daily,
      note: daily.company || "General",
      action: isQuestionSolved(daily.slug) ? "Review" : "Take it on"
    }));
  }

  const rec = recommendation(used);
  if (rec) {
    cards.push(nextCard({
      label: `Strengthen ${rec.topic.label.toLowerCase()}`,
      question: rec.question,
      note: `${rec.topic.solved} of ${rec.topic.total} solved`,
      action: "Try it"
    }));
  }

  grid.innerHTML = cards.join("") ||
    `<div class="next-card"><span class="next-title">Everything is solved</span><span class="card-note">Revisit saved problems, or contribute a new one.</span></div>`;
  grid.querySelectorAll("[data-slug]").forEach(btn => {
    btn.addEventListener("click", () => state.emit("navigateToQuestion", btn.dataset.slug));
  });
}

function renderTopics() {
  const grid = el("home-topics-grid");
  if (!grid) return;
  grid.innerHTML = topicStats().map(t => `
    <button type="button" class="topic-tile" data-topic="${t.id}">
      <span class="topic-name">${escapeHTML(t.label)}</span>
      <span class="topic-count">${t.solved}/${t.total}</span>
      <span class="meter"><i style="width:${Math.round(t.pct * 100)}%"></i></span>
    </button>`).join("");
  grid.querySelectorAll("[data-topic]").forEach(btn => {
    btn.addEventListener("click", () => state.emit("browseTopic", btn.dataset.topic));
  });
}

function renderProgress() {
  const box = el("home-progress");
  if (!box) return;
  const total = state.questions.length;
  const solved = state.questions.filter(q => state.solvedSlugs.has(q.slug)).length;

  const byDiff = ["Easy", "Medium", "Hard"].map(level => {
    const all = state.questions.filter(q => q.difficulty === level);
    const done = all.filter(q => state.solvedSlugs.has(q.slug)).length;
    const cls = level.toLowerCase();
    return `
      <button type="button" class="bar-row" data-diff="${cls}" title="Practice an unsolved ${cls} question">
        <span class="diff ${cls}">${level}</span>
        <span class="meter"><i class="${cls}" style="width:${all.length ? (done / all.length) * 100 : 0}%"></i></span>
        <span class="num">${done}/${all.length}</span>
      </button>`;
  }).join("");

  const activity = Activity.all();
  let days = "";
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const a = activity[dayKey(d)];
    const n = a ? a.runs + a.submits + a.solves : 0;
    days += `<i class="${n ? "on" : ""}" title="${formatDate(d)}: ${n ? `${n} action${n === 1 ? "" : "s"}` : "no practice"}"></i>`;
  }

  box.innerHTML = `
    <div class="big-stat"><b>${solved}</b><span>of ${total} solved</span></div>
    ${byDiff}
    <div class="streak-strip" aria-label="Practice in the last 14 days">${days}</div>
    <p class="card-note streak-summary"><span>Streak <strong>${Activity.currentStreak()}</strong> · best <strong>${Activity.longestStreak()}</strong></span><span>${Activity.solvesInLastDays(7)} solved this week</span></p>`;

  box.querySelectorAll("[data-diff]").forEach(btn => {
    btn.addEventListener("click", () => {
      const matching = state.questions.filter(q => q.difficulty.toLowerCase() === btn.dataset.diff);
      const target = matching.find(q => !state.solvedSlugs.has(q.slug)) || matching[0];
      if (target) state.emit("navigateToQuestion", target.slug);
    });
  });
}

async function renderCommunity() {
  const box = el("home-community");
  if (!box) return;
  const data = await loadCommunity();
  if (!data?.recent?.length) {
    box.innerHTML = "";
    return;
  }
  const people = data.contributors.length;
  box.innerHTML = `
    <p class="eyebrow">Latest changes · ${people} contributor${people === 1 ? "" : "s"}</p>
    <ul class="activity-list">
      ${data.recent.slice(0, 3).map(c => `
        <li><span>${escapeHTML(c.summary)}</span><small>${escapeHTML(c.author)} · ${formatDate(c.date)}</small></li>`).join("")}
    </ul>`;
}

export const HomePage = {
  render() {
    if (!state.questions.length) return;
    renderHeader();
    renderNext();
    renderTopics();
    renderProgress();
    renderCommunity();
  },

  init() {
    const openTarget = () => {
      const target = continueTarget();
      if (target) state.emit("navigateToQuestion", target.slug);
    };
    el("home-btn-resume")?.addEventListener("click", openTarget);
    el("home-btn-start")?.addEventListener("click", () => {
      const target = state.questions.find(q => q.difficulty === "Easy" && !state.solvedSlugs.has(q.slug)) || state.questions[0];
      if (target) state.emit("navigateToQuestion", target.slug);
    });
    el("home-btn-random")?.addEventListener("click", () => {
      const pool = state.questions.filter(q => !state.solvedSlugs.has(q.slug));
      const list = pool.length ? pool : state.questions;
      if (list.length) state.emit("navigateToQuestion", list[Math.floor(Math.random() * list.length)].slug);
    });
  }
};

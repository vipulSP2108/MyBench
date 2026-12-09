/**
 * Question Catalog
 * Topics, daily pick, "continue" target and related questions, shared by
 * the home, problems, progress, search and contribution views.
 */

import { state, isQuestionSolved, isQuestionAttempted } from "./state.js";
import { dayKey } from "./activity.js";

export const TOPICS = [
  { id: "aggregation", label: "Aggregation", tags: ["aggregation"] },
  { id: "join", label: "Joins", tags: ["join", "left-join", "self-join"] },
  { id: "window", label: "Window functions", tags: ["window-function", "lead-lag", "ranking"] },
  { id: "date", label: "Dates and time", tags: ["date-manipulation"] },
  { id: "cte", label: "CTEs", tags: ["cte"] },
  { id: "math", label: "Math and ratios", tags: ["math"] },
  { id: "logic", label: "Conditional logic", tags: ["conditional-logic", "case-statement"] }
];

export const DIFF_RANK = { easy: 1, medium: 2, hard: 3 };

export function topicsOf(q) {
  return TOPICS.filter(t => (q.tags || []).some(tag => t.tags.includes(tag)));
}

export function topicStats() {
  return TOPICS.map(t => {
    const questions = state.questions.filter(q => (q.tags || []).some(tag => t.tags.includes(tag)));
    const solved = questions.filter(q => state.solvedSlugs.has(q.slug)).length;
    return { ...t, questions, total: questions.length, solved, pct: questions.length ? solved / questions.length : 0 };
  }).filter(t => t.total > 0);
}

export function questionNumber(slug) {
  return state.questions.findIndex(q => q.slug === slug) + 1;
}

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dailyChallenge() {
  if (!state.questions.length) return null;
  const pool = state.questions.filter(q => !state.solvedSlugs.has(q.slug));
  const list = pool.length ? pool : state.questions;
  return list[hashStr(dayKey()) % list.length];
}

/** The last opened unsolved question, else something already attempted, else the first unsolved. */
export function continueTarget() {
  const saved = localStorage.getItem("sqlmaster_current_slug");
  return (saved && state.questions.find(q => q.slug === saved && !isQuestionSolved(q.slug))) ||
    state.questions.find(q => isQuestionAttempted(q.slug)) ||
    state.questions.find(q => !isQuestionSolved(q.slug)) ||
    state.questions[0] || null;
}

/** Easiest unsolved question in the weakest topic. */
export function recommendation(exclude = []) {
  const topics = topicStats().filter(t => t.solved < t.total).sort((a, b) => a.pct - b.pct || b.total - a.total);
  for (const topic of topics) {
    const question = topic.questions
      .filter(q => !state.solvedSlugs.has(q.slug) && !exclude.includes(q.slug))
      .sort((a, b) => DIFF_RANK[a.difficulty.toLowerCase()] - DIFF_RANK[b.difficulty.toLowerCase()])[0];
    if (question) return { question, topic };
  }
  return null;
}

/** Questions sharing the most topics, preferring the same difficulty. */
export function relatedQuestions(q, count = 3) {
  const mine = new Set(topicsOf(q).map(t => t.id));
  return state.questions
    .filter(other => other.slug !== q.slug)
    .map(other => {
      const shared = topicsOf(other).filter(t => mine.has(t.id)).length;
      return { other, score: shared * 4 + (other.difficulty === q.difficulty ? 2 : 0) + (state.solvedSlugs.has(other.slug) ? 0 : 1) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(r => r.other);
}

/** The learner's saved query for a question, or null if it is still the untouched starter. */
export function draftOf(slug) {
  const raw = localStorage.getItem(`sqlmaster_draft_${slug}`);
  if (!raw) return null;
  const body = raw.split("\n").filter(line => !line.trim().startsWith("--")).join("\n").trim();
  if (!body || /^select\s+\*\s+from\s+[\w"`]+\s*;?$/i.test(body)) return null;
  return body;
}

/**
 * Contribute Page
 * Ways to help, who has helped, where the question bank is thin, and the question
 * builder that runs a proposed reference solution in the browser engine before
 * it is shared.
 */

import { state } from "../../models/state.js";
import { Engine } from "../../models/engine.js";
import {
  buildQuestion, parseTables, issueURL, emptyInput, MIN_TEST_CASES, slugify, contributionHistory,
  recordContribution, clearContributionHistory, REPO_URL, TEMPLATES
} from "../../models/contribute.js";
import { loadCommunity, initials, hueOf } from "../../models/community.js";
import { topicStats, continueTarget } from "../../models/catalog.js";
import { gridHTML } from "../components/grid.js";
import { confirmDialog } from "../components/dialog.js";
import { el, escapeHTML, formatDate, showToast } from "../../utils.js";

const DRAFT_KEY = "sqlmaster_question_proposal";
const FIELDS = ["title", "difficulty", "company", "tags", "statement", "tables", "sql"];

const EXAMPLE = {
  title: "Repeat Buyers",
  difficulty: "Easy",
  company: "General",
  tags: "aggregation",
  statement: "Find every customer who placed more than one order. Return `customer_id` and `order_count`, ordered by `customer_id`.",
  tables: "orders: order_id INT, customer_id INT, order_date DATE\n1, 10, 2026-01-05\n2, 10, 2026-02-11\n3, 20, 2026-02-14",
  sql: "SELECT customer_id, COUNT(*) AS order_count\nFROM orders\nGROUP BY customer_id\nHAVING COUNT(*) > 1\nORDER BY customer_id;"
};

/** The question JSON from the last successful run; cleared whenever the form changes. */
let built = null;
/** Bumped on every edit, so a slow run can't unlock sharing for an older form. */
let revision = 0;

function readForm() {
  const form = Object.fromEntries(FIELDS.map(f => [f, el(`pq-${f}`)?.value || ""]));
  form.orderSensitive = !!el("pq-order")?.checked;
  return form;
}

function writeForm(values) {
  FIELDS.forEach(f => { const n = el(`pq-${f}`); if (n && values[f] !== undefined) n.value = values[f]; });
  const order = el("pq-order");
  if (order) order.checked = !!values.orderSensitive;
}

function saveDraft() {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(readForm())); } catch (e) {}
}

function setStatus(kind, html) {
  const box = el("pq-result");
  if (!box) return;
  box.className = `pq-result ${kind}`;
  box.innerHTML = html;
  box.hidden = false;
}

function setShareable(on) {
  const share = el("pq-share");
  const hint = el("pq-hint");
  if (share) share.hidden = !on;
  if (hint) hint.hidden = on;
}

function invalidate() {
  built = null;
  revision++;
  setShareable(false);
  const box = el("pq-result");
  if (box) box.hidden = true;
}

function validate(form) {
  if (!slugify(form.title)) throw new Error("Give the question a title.");
  if (state.questions.some(q => q.slug === slugify(form.title))) throw new Error("A question with this title already exists.");
  if (!form.statement.trim()) throw new Error("Write the problem statement.");
  if (!form.sql.trim()) throw new Error("Add your reference solution.");
}

async function runProposal() {
  invalidate();
  const started = revision;
  const btn = el("pq-run");
  try {
    const form = readForm();
    validate(form);
    const parsed = parseTables(form.tables);
    btn.disabled = true;
    setStatus("info", `<span class="spinner" aria-hidden="true"></span> <span id="pq-running">Running your solution...</span>`);
    const res = await Engine.runClientQuery(parsed.tables, parsed.data, form.sql);
    if (started !== revision) return;
    if (!res.success) throw new Error(res.error);
    // The edge case every question needs: run the same query on empty tables
    const empty = await Engine.runClientQuery(parsed.tables, emptyInput(parsed), form.sql);
    if (started !== revision) return;
    built = buildQuestion(form, parsed, res.rows, empty.success ? empty.rows : null);
    const count = `${res.rows.length} row${res.rows.length === 1 ? "" : "s"}`;
    const have = built.test_cases.length;
    const need = MIN_TEST_CASES[built.difficulty] - have;
    const gap = need > 0
      ? `<p class="card-note">Test cases: ${have} of ${MIN_TEST_CASES[built.difficulty]} needed for ${built.difficulty}. ${empty.success ? "An empty-tables case was added for you. " : ""}A maintainer will help add the rest, or you can add them in the pull request.</p>`
      : "";
    setStatus("ok", `<p><strong>Your query ran and returned ${count}.</strong> Check that this is the answer you expect.</p>${gap}
      ${gridHTML(res.rows, { limit: 20 })}`);
    setShareable(true);
  } catch (err) {
    setStatus("err", `<p><strong>Not ready to share yet</strong></p><pre>${escapeHTML(err.message)}</pre>`);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function copyJSON() {
  if (!built) return false;
  try {
    await navigator.clipboard.writeText(JSON.stringify(built, null, 2));
    return true;
  } catch (e) {
    showToast("Could not copy. Use Download instead.", "error");
    return false;
  }
}

function downloadJSON() {
  if (!built) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(built, null, 2) + "\n"], { type: "application/json" }));
  a.download = `${built.slug}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function openProposal() {
  if (!built) return;
  const json = JSON.stringify(built, null, 2);
  const title = `[PROPOSAL] ${built.title}`;
  const { url, fits } = issueURL({
    title,
    template: TEMPLATES.proposal,
    body: `**Difficulty:** ${built.difficulty}  \n**Company:** ${built.company}\n\n### Checks\nTest cases included: ${built.test_cases.length} of ${MIN_TEST_CASES[built.difficulty]} needed. The proposer is credited with a Co-authored-by line when this is merged.\n\n### Question file\n\`questions/${built.slug}.json\`\n\n\`\`\`json\n${json}\n\`\`\`\n`
  });
  if (!fits) {
    copyJSON();
    showToast("Question is too long for a link. JSON copied: paste it into the issue.");
  }
  recordContribution({ title, url });
  renderHistory();
  window.open(url, "_blank", "noopener");
}

function renderCoverage() {
  const box = el("community-coverage");
  if (!box) return;
  const topics = topicStats().sort((a, b) => a.total - b.total);
  const max = Math.max(...topics.map(t => t.total), 1);
  box.innerHTML = topics.map(t => `
    <button type="button" class="bar-row" data-topic="${t.id}" title="Tag your proposal with ${escapeHTML(t.label)}">
      <span>${escapeHTML(t.label)}</span>
      <span class="meter"><i style="width:${Math.max(3, Math.round((t.total / max) * 100))}%"></i></span>
      <span class="num">${t.total}</span>
    </button>`).join("");

  box.querySelectorAll("[data-topic]").forEach(row => row.addEventListener("click", () => {
    const input = el("pq-tags");
    const topic = topics.find(t => t.id === row.dataset.topic);
    if (!input || !topic) return;
    const tags = input.value.split(",").map(t => t.trim()).filter(Boolean);
    if (!tags.includes(topic.tags[0])) tags.push(topic.tags[0]);
    input.value = tags.join(", ");
    saveDraft();
    invalidate();
    CommunityPage.focusBuilder();
  }));
}

function renderHistory() {
  const card = el("community-history");
  const list = el("com-history-list");
  if (!card || !list) return;
  const items = contributionHistory();
  card.hidden = !items.length;
  list.innerHTML = items.map(item => `
    <li>
      <a href="${escapeHTML(item.url)}" target="_blank" rel="noopener">${escapeHTML(item.title)}</a>
      <time>${formatDate(item.at)}</time>
    </li>`).join("");
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function personHTML(person) {
  const work = [
    person.added && `${plural(person.added, "question")} added`,
    person.improved && `${plural(person.improved, "question")} improved`,
    person.commits && plural(person.commits, "commit")
  ].filter(Boolean).join(" · ");
  return `
    <li>
      <span class="avatar" style="--h:${hueOf(person.name)}" aria-hidden="true">${escapeHTML(initials(person.name))}</span>
      <span class="com-person"><strong>${escapeHTML(person.name)}</strong><small>${work}</small></span>
      <small class="com-when" title="Last contribution">${formatDate(person.last)}</small>
    </li>`;
}

async function renderActivity() {
  const people = el("community-people");
  const recent = el("community-recent");
  if (!people || !recent) return;
  const data = await loadCommunity();

  if (!data?.contributors?.length) {
    const note = (path, label) => `<p class="card-note">This is generated when the site is published.
      <a href="${REPO_URL}/${path}" target="_blank" rel="noopener">${label}</a>.</p>`;
    people.innerHTML = note("graphs/contributors", "See contributors on GitHub");
    recent.innerHTML = note("commits/main", "See recent commits on GitHub");
    return;
  }

  people.innerHTML = `
    <ul class="com-people">
      ${data.contributors.slice(0, 12).map(personHTML).join("")}
      <li class="com-invite">
        <span class="avatar" aria-hidden="true">+</span>
        <span class="com-person"><strong>You</strong><small>Your name appears here after your first merged pull request.</small></span>
      </li>
    </ul>`;

  recent.innerHTML = `
    <ul class="activity-list">
      ${data.recent.slice(0, 6).map(c => `
        <li>
          <a href="${REPO_URL}/commit/${encodeURIComponent(c.hash)}" target="_blank" rel="noopener">${escapeHTML(c.summary)}</a>
          <small>${escapeHTML(c.author)} · ${formatDate(c.date)}</small>
        </li>`).join("")}
    </ul>`;
}

export const CommunityPage = {
  focusBuilder() {
    el("community-builder")?.scrollIntoView({ behavior: "smooth", block: "start" });
    el("pq-title")?.focus({ preventScroll: true });
  },

  render() {
    const total = el("community-total");
    if (total && state.questions.length) total.textContent = state.questions.length;
    renderCoverage();
    renderHistory();
    renderActivity();
  },

  init() {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (draft) writeForm(draft);
    } catch (e) {}

    el("pq-form")?.addEventListener("input", () => { saveDraft(); invalidate(); });
    el("pq-form")?.addEventListener("submit", (e) => { e.preventDefault(); runProposal(); });
    el("pq-form")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (!el("pq-run").disabled) runProposal();
      }
    });

    el("pq-example")?.addEventListener("click", async () => {
      const hasWork = ["title", "statement", "tables", "sql"].some(f => el(`pq-${f}`)?.value.trim());
      if (hasWork && !await confirmDialog({
        title: "Replace your draft?",
        body: "The example overwrites what you have written in the builder.",
        confirmLabel: "Use the example"
      })) return;
      writeForm(EXAMPLE);
      saveDraft();
      invalidate();
    });
    el("pq-clear")?.addEventListener("click", async () => {
      if (!await confirmDialog({
        title: "Clear this draft?",
        body: "Everything in the question builder is removed.",
        confirmLabel: "Clear draft",
        tone: "danger"
      })) return;
      el("pq-form").reset();
      localStorage.removeItem(DRAFT_KEY);
      invalidate();
    });

    el("pq-copy")?.addEventListener("click", async () => { if (await copyJSON()) showToast("Question JSON copied"); });
    el("pq-download")?.addEventListener("click", downloadJSON);
    el("pq-issue")?.addEventListener("click", openProposal);

    el("com-history-clear")?.addEventListener("click", async () => {
      if (!await confirmDialog({
        title: "Clear this list?",
        body: "Anything you posted on GitHub stays there.",
        confirmLabel: "Clear list"
      })) return;
      clearContributionHistory();
      renderHistory();
    });

    el("btn-path-propose")?.addEventListener("click", () => CommunityPage.focusBuilder());
    el("btn-path-practice")?.addEventListener("click", () => {
      const target = continueTarget();
      if (target) state.emit("navigateToQuestion", target.slug);
    });
    el("home-band-propose")?.addEventListener("click", () => {
      state.emit("switchView", "community");
      requestAnimationFrame(() => CommunityPage.focusBuilder());
    });

    state.on("engineLoading", (loading) => {
      const text = el("pq-running");
      if (text) text.textContent = loading ? "Loading the SQL engine (first run only)..." : "Running your solution...";
    });
  }
};

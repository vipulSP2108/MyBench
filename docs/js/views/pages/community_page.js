/**
 * Community Page
 * Ways to contribute, topic coverage gaps, and the question builder that runs a
 * proposed reference solution in the browser engine before sharing it.
 */

import { state } from "../../models/state.js";
import { Engine } from "../../models/engine.js";
import { buildQuestion, parseTables, issueURL, slugify, TEMPLATES } from "../../models/contribute.js";
import { HomePage } from "./home_page.js";
import { DescriptionComponent } from "../components/description.js";
import { el, escapeHTML, showToast } from "../../utils.js";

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

function invalidate() {
  built = null;
  el("pq-share")?.setAttribute("hidden", "");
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
  const btn = el("pq-run");
  try {
    const form = readForm();
    validate(form);
    const parsed = parseTables(form.tables);
    btn.disabled = true;
    setStatus("info", "Running your solution in the browser engine...");
    const res = await Engine.runClientQuery(parsed.tables, parsed.data, form.sql);
    if (!res.success) throw new Error(res.error);
    built = buildQuestion(form, parsed, res.rows);
    setStatus("ok", `<strong>Query ran: ${res.rows.length} row${res.rows.length === 1 ? "" : "s"}.</strong> Check that this is the answer you expect.
      <div class="pq-output">${DescriptionComponent.createTableHTML(res.rows.slice(0, 20))}</div>`);
    el("pq-share")?.removeAttribute("hidden");
  } catch (err) {
    setStatus("err", `<pre>${escapeHTML(err.message)}</pre>`);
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
    showToast("Could not copy. Use Download instead.");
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
  const { url, fits } = issueURL({
    title: `[PROPOSAL] ${built.title}`,
    template: TEMPLATES.proposal,
    body: `**Difficulty:** ${built.difficulty}  \n**Company:** ${built.company}\n\n### Question file\n\`questions/${built.slug}.json\`\n\n\`\`\`json\n${json}\n\`\`\`\n`
  });
  if (!fits) {
    copyJSON();
    showToast("Question is too long for a link. JSON copied: paste it into the issue.");
  }
  window.open(url, "_blank", "noopener");
}

function renderCoverage() {
  const box = el("community-coverage");
  if (!box) return;
  const topics = HomePage.topicStats().sort((a, b) => a.total - b.total);
  const max = Math.max(...topics.map(t => t.total), 1);
  box.innerHTML = topics.map(t => `
    <button class="cov-row" data-topic="${t.id}" title="Propose a ${escapeHTML(t.label)} question">
      <span class="cov-name">${escapeHTML(t.label)}</span>
      <span class="cov-bar"><i style="width:${Math.max(3, Math.round((t.total / max) * 100))}%"></i></span>
      <span class="cov-num">${t.total}</span>
    </button>`).join("");
  box.querySelectorAll(".cov-row").forEach(row => row.addEventListener("click", () => {
    const tags = el("pq-tags");
    const topic = topics.find(t => t.id === row.dataset.topic);
    if (tags && topic) tags.value = topic.tags[0];
    saveDraft();
    invalidate();
    CommunityPage.focusBuilder();
  }));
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
  },

  init() {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (draft) writeForm(draft);
    } catch (e) {}

    el("pq-form")?.addEventListener("input", () => { saveDraft(); invalidate(); });
    el("pq-form")?.addEventListener("submit", (e) => { e.preventDefault(); runProposal(); });
    el("pq-example")?.addEventListener("click", () => {
      const hasWork = ["title", "statement", "tables", "sql"].some(f => el(`pq-${f}`)?.value.trim());
      if (hasWork && !confirm("Replace your current draft with the example?")) return;
      writeForm(EXAMPLE);
      saveDraft();
      invalidate();
    });
    el("pq-clear")?.addEventListener("click", () => {
      if (!confirm("Clear this draft?")) return;
      el("pq-form").reset();
      localStorage.removeItem(DRAFT_KEY);
      invalidate();
    });
    el("pq-copy")?.addEventListener("click", async () => { if (await copyJSON()) showToast("Question JSON copied"); });
    el("pq-download")?.addEventListener("click", downloadJSON);
    el("pq-issue")?.addEventListener("click", openProposal);

    el("btn-path-propose")?.addEventListener("click", () => CommunityPage.focusBuilder());
    el("btn-path-practice")?.addEventListener("click", () => {
      const target = HomePage.getContinueTarget();
      if (target) state.emit("navigateToQuestion", target.slug);
    });
    el("home-band-propose")?.addEventListener("click", () => {
      state.emit("switchView", "community");
      requestAnimationFrame(() => CommunityPage.focusBuilder());
    });
    el("home-band-community")?.addEventListener("click", () => state.emit("switchView", "community"));
  }
};

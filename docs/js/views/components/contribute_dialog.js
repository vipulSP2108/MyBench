/**
 * Contribution touchpoints on the practice screen:
 * the "improve this question" dialog and the card shown after a first solve.
 */

import { state } from "../../models/state.js";
import { issueURL, recordContribution, LINKS, TEMPLATES } from "../../models/contribute.js";
import { el } from "../../utils.js";
import { EditorComponent } from "./editor.js";

const KINDS = {
  wrong: { title: "Wrong result", template: TEMPLATES.bug, ask: "What did you expect, and what did the checker say?" },
  edge: { title: "Missing edge case", template: TEMPLATES.bug, ask: "Which input should be tested, and what should it return?" },
  unclear: { title: "Unclear statement", template: TEMPLATES.bug, ask: "Which part is confusing, and how would you word it?" },
  other: { title: "Improvement", template: TEMPLATES.proposal, ask: "What would make this question better?" }
};

let lastFocus = null;

function selectedKind() {
  return document.querySelector('input[name="improve-kind"]:checked')?.value || "wrong";
}

export const ContributeDialog = {
  isOpen() {
    return el("improve-modal")?.style.display === "flex";
  },

  open(kind = "wrong") {
    const q = state.currentQuestion;
    const modal = el("improve-modal");
    if (!q || !modal) return;
    lastFocus = document.activeElement;
    el("improve-question-name").textContent = q.title;
    const radio = document.querySelector(`input[name="improve-kind"][value="${kind}"]`);
    if (radio) radio.checked = true;
    el("improve-details").value = "";
    el("improve-details").placeholder = KINDS[selectedKind()].ask;
    el("improve-include-sql").checked = false;
    modal.style.display = "flex";
    el("improve-details").focus();
  },

  close() {
    const modal = el("improve-modal");
    if (!modal || !ContributeDialog.isOpen()) return;
    modal.style.display = "none";
    lastFocus?.focus?.();
  },

  submit() {
    const q = state.currentQuestion;
    if (!q) return;
    const kind = KINDS[selectedKind()];
    const details = el("improve-details").value.trim();
    let body = `**Question:** \`${q.slug}\` (${LINKS.questionSource(q.slug)})\n\n### Details\n${details || "_Describe the issue._"}\n`;
    if (el("improve-include-sql").checked) {
      body += `\n### My SQL\n\`\`\`sql\n${EditorComponent.getQueryCode().trim()}\n\`\`\`\n`;
    }
    const title = `[${kind.title}] ${q.title}`;
    const { url } = issueURL({ title, body, template: kind.template });
    recordContribution({ title, url });
    window.open(url, "_blank", "noopener");
    ContributeDialog.close();
  },

  showSolved() {
    const card = el("solved-card");
    if (!card || !state.currentQuestion) return;
    const total = state.questions.length;
    el("solved-card-sub").textContent = `${state.solvedSlugs.size} of ${total} solved.`;
    el("solved-card-next").style.display = state.solvedSlugs.size < total ? "" : "none";
    card.style.display = "block";
  },

  hideSolved() {
    const card = el("solved-card");
    if (card) card.style.display = "none";
  },

  nextUnsolved() {
    const list = state.questions;
    const start = list.findIndex(q => q.slug === state.currentQuestion?.slug);
    for (let i = 1; i <= list.length; i++) {
      const q = list[(start + i) % list.length];
      if (!state.solvedSlugs.has(q.slug)) return state.emit("navigateToQuestion", q.slug);
    }
  },

  init() {
    el("btn-improve-question")?.addEventListener("click", () => ContributeDialog.open("wrong"));
    el("btn-add-edge-case")?.addEventListener("click", () => ContributeDialog.open("edge"));
    el("btn-close-improve-modal")?.addEventListener("click", () => ContributeDialog.close());
    el("btn-cancel-improve")?.addEventListener("click", () => ContributeDialog.close());
    el("btn-submit-improve")?.addEventListener("click", () => ContributeDialog.submit());
    el("improve-modal")?.addEventListener("mousedown", (e) => {
      if (e.target === el("improve-modal")) ContributeDialog.close();
    });
    document.querySelectorAll('input[name="improve-kind"]').forEach(r => r.addEventListener("change", () => {
      el("improve-details").placeholder = KINDS[selectedKind()].ask;
    }));
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && ContributeDialog.isOpen()) {
        e.preventDefault();
        e.stopPropagation();
        ContributeDialog.close();
      }
    }, true);

    el("solved-card-close")?.addEventListener("click", () => ContributeDialog.hideSolved());
    el("solved-card-next")?.addEventListener("click", () => {
      ContributeDialog.hideSolved();
      ContributeDialog.nextUnsolved();
    });
    el("solved-card-edge")?.addEventListener("click", () => {
      ContributeDialog.hideSolved();
      ContributeDialog.open("edge");
    });
  },

  syncSourceLink(slug) {
    const a = el("link-question-source");
    if (a) a.href = LINKS.questionSource(slug);
  }
};

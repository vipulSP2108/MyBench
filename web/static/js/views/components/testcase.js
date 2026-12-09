/**
 * Results & Test Case Component
 * "Result" shows the verdict and how the output differs from what was expected.
 * "Test cases" shows each case's input tables and lets the learner edit or add cases.
 */

import { state } from "../../models/state.js";
import { Engine } from "../../models/engine.js";
import { SchemaParser } from "../../models/schema_parser.js";
import { valsEqual } from "../../models/comparator.js";
import { el, escapeHTML, showToast } from "../../utils.js";
import { gridHTML } from "./grid.js";
import { ICONS } from "./icons.js";
import { confirmDialog } from "./dialog.js";

const clone = (v) => JSON.parse(JSON.stringify(v));
let resultIndex = 0;
let lastMode = "run";

function casesOfQuestion() {
  const q = state.currentQuestion;
  if (!q) return [];
  if (q.test_cases?.length) return q.test_cases;
  if (!q.sample_data) return [];
  q.test_cases = [{
    test_case_id: "tc_1_baseline",
    description: "Sample data",
    category: "normal",
    input_data: clone(q.sample_data),
    expected_output: q.expected_output || []
  }];
  return q.test_cases;
}

const caseLabel = (tc, i) => tc.category === "custom" ? (tc.description || `Custom ${i + 1}`) : `Case ${i + 1}`;

const columnsOf = (tableName, rows) => rows?.length
  ? Object.keys(rows[0])
  : (state.currentQuestion?.tables || []).find(t => t.table_name === tableName)?.columns.map(c => c.column_name) || [];

/* ---------- Comparing outputs ---------- */

/** Works out which columns, cells and rows differ, mirroring the grading rules. */
function diffOutputs(expected, actual, orderSensitive) {
  const expCols = expected.length ? Object.keys(expected[0]) : [];
  const actCols = actual.length ? Object.keys(actual[0]) : [];
  const lower = (cols) => cols.map(c => c.toLowerCase());
  const missingCols = expCols.filter(c => !lower(actCols).includes(c.toLowerCase()));
  const extraCols = actCols.filter(c => !lower(expCols).includes(c.toLowerCase()));
  const renamedSingle = expCols.length === 1 && actCols.length === 1;
  const columnsDiffer = !renamedSingle && expected.length > 0 && actual.length > 0 && (missingCols.length > 0 || extraCols.length > 0);

  const yours = { cols: new Set(), rows: new Set(), cells: new Set() };
  const wanted = { cols: new Set(), rows: new Set(), cells: new Set() };

  if (columnsDiffer) {
    extraCols.forEach(c => yours.cols.add(c.toLowerCase()));
    missingCols.forEach(c => wanted.cols.add(c.toLowerCase()));
    return { yours, wanted, columnsDiffer, missingCols, extraCols };
  }

  const get = (row, col) => {
    const key = Object.keys(row).find(k => k.toLowerCase() === col.toLowerCase()) ?? (renamedSingle ? Object.keys(row)[0] : col);
    return row[key];
  };
  const same = (e, a) => expCols.every(c => valsEqual(get(e, c), get(a, c)));
  const strict = orderSensitive === true || ["true", "full", "1"].includes(String(orderSensitive).toLowerCase());

  if (strict) {
    actual.forEach((row, i) => {
      if (!expected[i]) { yours.rows.add(i); return; }
      expCols.forEach((c, ci) => {
        if (!valsEqual(get(expected[i], c), get(row, c))) {
          yours.cells.add(`${i}:${(actCols[renamedSingle ? 0 : lower(actCols).indexOf(c.toLowerCase())] ?? actCols[ci]).toLowerCase()}`);
          wanted.cells.add(`${i}:${c.toLowerCase()}`);
        }
      });
    });
    expected.forEach((_, i) => { if (!actual[i]) wanted.rows.add(i); });
  } else {
    const used = new Set();
    expected.forEach((row, i) => {
      const match = actual.findIndex((a, j) => !used.has(j) && same(row, a));
      if (match === -1) wanted.rows.add(i);
      else used.add(match);
    });
    actual.forEach((_, j) => { if (!used.has(j)) yours.rows.add(j); });
  }
  return { yours, wanted, columnsDiffer, missingCols, extraCols };
}

function explain(expected, actual, diff) {
  if (diff.columnsDiffer) {
    const parts = [];
    if (diff.missingCols.length) parts.push(`missing ${diff.missingCols.map(c => `<code>${escapeHTML(c)}</code>`).join(", ")}`);
    if (diff.extraCols.length) parts.push(`unexpected ${diff.extraCols.map(c => `<code>${escapeHTML(c)}</code>`).join(", ")}`);
    return `The columns don't match: ${parts.join(" and ")}. Check your column aliases.`;
  }
  if (expected.length !== actual.length) {
    return `Expected ${expected.length} row${expected.length === 1 ? "" : "s"}, got ${actual.length}. Check your filters and join conditions.`;
  }
  if (diff.yours.cells.size) return "The row count is right, but the highlighted values differ. The order of rows matters here.";
  return "The row count is right, but the highlighted rows don't match.";
}

/* ---------- Errors ---------- */

function errorHTML(message) {
  const text = String(message || "Unknown error");
  const line = text.match(/LINE (\d+)/i)?.[1] || text.match(/at line (\d+)/i)?.[1];
  const tips = [
    [/engine failed to load/i, "The SQL engine is downloaded the first time you run a query. Check your connection and try again."],
    [/syntax error/i, "Look just before the position the error points to: a missing comma, bracket or keyword is the usual cause."],
    [/table .*does not exist|catalog error.*table/i, "That table isn't part of this question. The tables you can use are listed in the problem."],
    [/column .*not found|referenced column|unknown column/i, "That column name doesn't exist in the tables you selected from. Check spelling and table aliases."],
    [/group by/i, "Every selected column must be aggregated or listed in GROUP BY."],
    [/function .*does not exist|no function matches/i, "The browser engine doesn't support that function or argument type. Try an equivalent one."],
    [/ambiguous/i, "Two tables share that column name. Prefix it with the table or its alias."]
  ];
  const tip = tips.find(([re]) => re.test(text))?.[1];
  return `
    <div class="error-box" role="alert">
      ${line ? `<p class="error-line">Line ${line}</p>` : ""}
      <pre>${escapeHTML(text)}</pre>
      ${tip ? `<p class="error-tip">${tip}</p>` : ""}
    </div>`;
}

function verdictHTML(tone, title, detail) {
  const icon = tone === "ok" ? ICONS.check(16) : ICONS.cross(16);
  return `<div class="verdict ${tone}">${icon}<strong>${title}</strong>${detail ? `<span>${detail}</span>` : ""}</div>`;
}

function setBodyView(view) {
  const results = el("console-results");
  const cases = el("console-cases");
  if (results) results.hidden = view !== "result";
  if (cases) cases.hidden = view !== "cases";
  document.querySelectorAll(".res-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.view === view));
}

export const TestcaseComponent = {
  init() {
    document.querySelectorAll(".res-tab").forEach(tab => {
      tab.addEventListener("click", () => {
        TestcaseComponent.show(tab.dataset.view);
        state.emit("revealResults");
      });
    });
    el("btn-add-custom-case")?.addEventListener("click", () => TestcaseComponent.addNewCustomCase());
  },

  show(view) {
    setBodyView(view);
    if (view === "cases") TestcaseComponent.renderTestcasePanel(state.activeTestCaseIndex || 0);
  },

  /* ---------- Result tab ---------- */

  renderIdle() {
    const box = el("console-results");
    if (!box) return;
    box.innerHTML = `
      <div class="empty compact">
        <h3>No results yet</h3>
        <p><strong>Run</strong> checks your query against the test cases. <strong>Submit</strong> also records the question as solved.</p>
      </div>`;
  },

  renderLoading(message) {
    setBodyView("result");
    const box = el("console-results");
    if (!box) return;
    box.innerHTML = `<div class="running" role="status"><span class="spinner"></span><span id="running-message">${escapeHTML(message)}</span></div>`;
  },

  setLoadingMessage(message) {
    const node = el("running-message");
    if (node) node.textContent = message;
  },

  renderError(message) {
    setBodyView("result");
    const box = el("console-results");
    if (box) box.innerHTML = verdictHTML("bad", "Query failed") + errorHTML(message);
  },

  renderResults(data, mode = lastMode) {
    lastMode = mode;
    state.testResults = data;
    if (data?.error && !data.test_cases) return TestcaseComponent.renderError(data.error);

    const results = data?.test_cases || [];
    const firstFail = results.findIndex(r => !r.passed);
    resultIndex = firstFail === -1 ? 0 : firstFail;
    setBodyView("result");
    TestcaseComponent.drawResult();
  },

  drawResult() {
    const box = el("console-results");
    const data = state.testResults;
    if (!box || !data?.test_cases) return;
    const results = data.test_cases;
    const tc = results[resultIndex] || results[0];
    if (!tc) {
      box.innerHTML = `<div class="grid-empty">This question has no test cases.</div>`;
      return;
    }

    const passed = results.filter(r => r.passed).length;
    const allPassed = passed === results.length;
    const errored = results.some(r => r.error);
    const ms = data.total_ms ?? results.reduce((sum, r) => sum + (r.elapsed_ms || 0), 0);
    const title = allPassed ? (lastMode === "submit" ? "Accepted" : "All cases pass") : errored ? "Runtime error" : "Wrong answer";
    const detail = `${passed}/${results.length} passed · ${ms} ms`;
    const nudge = allPassed && lastMode === "run" ? `<p class="verdict-note">Submit to record this question as solved.</p>` : "";

    const pills = results.length > 1 ? `
      <div class="case-tabs" role="tablist" aria-label="Test case results">
        ${results.map((r, i) => `
          <button type="button" role="tab" aria-selected="${i === resultIndex}" class="case-pill ${r.passed ? "pass" : "fail"} ${i === resultIndex ? "active" : ""}" data-result="${i}" title="${escapeHTML(r.description || "")}">
            ${r.passed ? ICONS.check(11) : ICONS.cross(11)} Case ${i + 1}
          </button>`).join("")}
      </div>` : "";

    let body = "";
    if (tc.error) {
      body = errorHTML(tc.error);
    } else {
      const expected = tc.expected_output || [];
      const actual = tc.actual_output || [];
      const diff = tc.passed ? null : diffOutputs(expected, actual, state.currentQuestion?.order_sensitive);
      body = `
        ${diff ? `<p class="diff-explain">${explain(expected, actual, diff)}</p>` : ""}
        <div class="compare">
          <div><h4>Your output <span>${actual.length} row${actual.length === 1 ? "" : "s"}</span></h4>${gridHTML(actual, { marks: diff?.yours })}</div>
          <div><h4>Expected <span>${expected.length} row${expected.length === 1 ? "" : "s"}</span></h4>${gridHTML(expected, { marks: diff?.wanted })}</div>
        </div>`;
    }

    box.innerHTML = `
      ${verdictHTML(allPassed ? "ok" : "bad", title, detail)}
      ${nudge}
      ${pills}
      <p class="case-desc">${escapeHTML(tc.description || `Case ${resultIndex + 1}`)}
        <button type="button" class="btn-link" data-open-case="${resultIndex}">View input</button></p>
      ${body}`;

    box.querySelectorAll("[data-result]").forEach(btn => btn.addEventListener("click", () => {
      resultIndex = Number(btn.dataset.result);
      TestcaseComponent.drawResult();
    }));
    box.querySelector("[data-open-case]")?.addEventListener("click", () => {
      state.activeTestCaseIndex = resultIndex;
      TestcaseComponent.show("cases");
    });
  },

  /* ---------- Test cases tab ---------- */

  renderTestcasePanel(idx = 0) {
    const cases = casesOfQuestion();
    idx = Math.max(0, Math.min(idx, cases.length - 1));
    state.activeTestCaseIndex = idx;

    const count = el("cases-count");
    if (count) count.textContent = cases.length || "";

    const tabs = el("test-case-tabs");
    const detail = el("case-detail");
    if (!tabs || !detail) return;

    tabs.innerHTML = cases.map((tc, i) => `
      <button type="button" class="case-pill ${i === idx ? "active" : ""}" data-case="${i}" title="${escapeHTML(tc.description || "")}">
        ${escapeHTML(caseLabel(tc, i))}${tc.is_edited && tc.category !== "custom" ? `<span class="edited-dot" title="Edited by you"></span>` : ""}
      </button>`).join("");
    tabs.querySelectorAll("[data-case]").forEach(btn => btn.addEventListener("click", () => {
      state.editingTestCaseIndex = null;
      TestcaseComponent.renderTestcasePanel(Number(btn.dataset.case));
    }));

    const tc = cases[idx];
    if (!tc) {
      detail.innerHTML = `<div class="grid-empty">This question has no test cases.</div>`;
      return;
    }

    if (state.editingTestCaseIndex === idx) {
      detail.innerHTML = TestcaseComponent.renderTestCaseEditor(tc);
      TestcaseComponent.attachTestCaseEditorListeners(tc, idx);
      return;
    }

    const input = tc.input_data || tc.tables || state.currentQuestion?.sample_data || {};
    detail.innerHTML = `
      <div class="case-head">
        <p>${escapeHTML(tc.description || `Case ${idx + 1}`)}</p>
        <div class="case-actions">
          <button type="button" id="btn-toggle-edit-tc" class="btn-sm btn-secondary">Edit input</button>
          ${tc.is_edited && tc.category !== "custom" ? `<button type="button" id="btn-reset-tc" class="btn-sm btn-ghost">Restore original</button>` : ""}
          ${tc.category === "custom" ? `<button type="button" id="btn-delete-tc" class="btn-sm btn-ghost text-danger">Delete case</button>` : ""}
        </div>
      </div>
      ${Object.entries(input).map(([table, rows]) => `
        <h4 class="grid-title">Input <code>${escapeHTML(table)}</code></h4>
        ${gridHTML(rows, { columns: columnsOf(table, rows), limit: 50 })}`).join("") || `<div class="grid-empty">No input tables.</div>`}
      <h4 class="grid-title">Expected output</h4>
      ${gridHTML(tc.expected_output || [])}`;

    el("btn-toggle-edit-tc")?.addEventListener("click", () => {
      state.editingTestCaseIndex = idx;
      TestcaseComponent.renderTestcasePanel(idx);
    });
    el("btn-reset-tc")?.addEventListener("click", () => TestcaseComponent.resetTestCaseToDefault(idx));
    el("btn-delete-tc")?.addEventListener("click", () => TestcaseComponent.deleteCustomCase(idx));
  },

  renderTestCaseEditor(tc) {
    const asTable = state.testcaseEditMode === "table";
    const input = tc.input_data || {};
    let editor = "";

    if (!asTable) {
      editor = `<textarea id="tc-json-editor" class="tc-json" spellcheck="false" aria-label="Input tables as JSON">${escapeHTML(JSON.stringify(input, null, 2))}</textarea>`;
    } else if (!Object.keys(input).length) {
      editor = `<div class="grid-empty">No tables in this case. Switch to JSON to define them.</div>`;
    } else {
      editor = Object.entries(input).map(([table, rows = []]) => {
        const cols = columnsOf(table, rows);
        const types = cols.map(c => SchemaParser.getColumnType(table, c, state.currentQuestion?.tables));
        const body = rows.map((row, r) => `
          <tr>
            ${cols.map((c, i) => {
              const raw = row[c] === null || row[c] === undefined ? "" : String(row[c]);
              const parsed = SchemaParser.parseColumnValue(raw, types[i]);
              return `<td><input type="text" class="tc-cell-input ${parsed.valid ? "" : "has-error"}" value="${escapeHTML(raw)}" placeholder="NULL"
                data-table="${escapeHTML(table)}" data-row="${r}" data-col="${escapeHTML(c)}" data-type="${escapeHTML(types[i])}"
                aria-label="${escapeHTML(`${table} row ${r + 1} ${c}`)}" title="${parsed.valid ? "" : escapeHTML(parsed.error || "Invalid value")}"></td>`;
            }).join("")}
            <td class="tc-row-actions"><button type="button" class="icon-btn tc-row-del-btn" data-table="${escapeHTML(table)}" data-row="${r}" aria-label="Delete row ${r + 1}">${ICONS.cross(12)}</button></td>
          </tr>`).join("");
        return `
          <div class="tc-edit-head">
            <h4 class="grid-title">Input <code>${escapeHTML(table)}</code></h4>
            <button type="button" class="btn-sm btn-ghost tc-btn-add-row" data-table="${escapeHTML(table)}">+ Row</button>
          </div>
          <div class="grid-wrap">
            <table class="data-table editable">
              <thead><tr>${cols.map((c, i) => `<th>${escapeHTML(c)}<small>${escapeHTML(types[i])}</small></th>`).join("")}<th><span class="sr-only">Remove</span></th></tr></thead>
              <tbody>${body || `<tr><td colspan="${cols.length + 1}">No rows yet.</td></tr>`}</tbody>
            </table>
          </div>`;
      }).join("");
    }

    return `
      <div class="case-head">
        <p>Change the rows, then save. The expected output is recalculated from the reference query.</p>
        <div class="seg" aria-label="Editing mode">
          <button type="button" id="btn-tc-mode-table" class="${asTable ? "active" : ""}">Table</button>
          <button type="button" id="btn-tc-mode-json" class="${asTable ? "" : "active"}">JSON</button>
        </div>
      </div>
      ${editor}
      <div class="case-actions end">
        <button type="button" id="btn-tc-cancel-edit" class="btn-sm btn-ghost">Cancel</button>
        <button type="button" id="btn-tc-save-edit" class="btn-sm btn-primary">Save case</button>
      </div>`;
  },

  attachTestCaseEditorListeners(tc, idx) {
    const tables = () => state.currentQuestion?.tables;
    const redraw = () => TestcaseComponent.renderTestcasePanel(idx);
    const describe = (err) => `${err.table}, row ${err.row + 1}, ${err.col}: ${err.error}`;

    el("btn-tc-mode-table")?.addEventListener("click", () => {
      const json = el("tc-json-editor");
      if (json) {
        try {
          const check = SchemaParser.validateAllTables(JSON.parse(json.value), tables());
          if (!check.valid) return showToast(describe(check.errors[0]), "error");
          tc.input_data = check.normalizedData;
        } catch (err) {
          return showToast("Fix the JSON before switching to the table view", "error");
        }
      }
      state.testcaseEditMode = "table";
      redraw();
    });

    el("btn-tc-mode-json")?.addEventListener("click", () => {
      state.testcaseEditMode = "json";
      redraw();
    });

    el("btn-tc-cancel-edit")?.addEventListener("click", () => {
      // A custom case that was never saved keeps its sample rows
      state.editingTestCaseIndex = null;
      redraw();
    });

    document.querySelectorAll(".tc-btn-add-row").forEach(btn => btn.addEventListener("click", () => {
      const rows = tc.input_data[btn.dataset.table];
      if (!rows) return;
      rows.push(Object.fromEntries(columnsOf(btn.dataset.table, rows).map(c => [c, null])));
      redraw();
    }));

    document.querySelectorAll(".tc-row-del-btn").forEach(btn => btn.addEventListener("click", () => {
      tc.input_data[btn.dataset.table]?.splice(Number(btn.dataset.row), 1);
      redraw();
    }));

    document.querySelectorAll(".tc-cell-input").forEach(input => {
      const apply = () => {
        const { table, row, col, type } = input.dataset;
        const parsed = SchemaParser.parseColumnValue(input.value, type);
        input.classList.toggle("has-error", !parsed.valid);
        input.title = parsed.valid ? "" : parsed.error || "Invalid value";
        const target = tc.input_data[table]?.[Number(row)];
        if (target) target[col] = parsed.valid ? parsed.value : input.value;
        return parsed;
      };
      input.addEventListener("input", apply);
      input.addEventListener("blur", () => {
        const parsed = apply();
        if (parsed.valid && parsed.formatted !== undefined && input.value.trim() !== "") {
          input.value = parsed.formatted === "NULL" ? "" : parsed.formatted;
        }
      });
    });

    el("btn-tc-save-edit")?.addEventListener("click", async () => {
      const save = el("btn-tc-save-edit");
      let data = tc.input_data;
      if (state.testcaseEditMode === "json") {
        try {
          data = JSON.parse(el("tc-json-editor").value);
        } catch (err) {
          return showToast(`Invalid JSON: ${err.message}`, "error");
        }
      }

      const check = SchemaParser.validateAllTables(data, tables());
      if (!check.valid) {
        const first = check.errors[0];
        showToast(describe(first), "error");
        const bad = document.querySelector(`.tc-cell-input[data-table="${first.table}"][data-row="${first.row}"][data-col="${first.col}"]`);
        bad?.classList.add("has-error");
        bad?.focus();
        return;
      }

      tc.input_data = check.normalizedData;
      tc.is_edited = true;
      if (save) {
        save.disabled = true;
        save.textContent = "Calculating…";
      }
      try {
        const derived = await Engine.deriveExpectedOutput(state.currentQuestion.slug, tc.input_data);
        if (derived.success) tc.expected_output = derived.expected_output;
        state.editingTestCaseIndex = null;
        redraw();
        showToast("Test case saved");
      } catch (err) {
        console.error("Could not derive expected output:", err);
        showToast(`Could not calculate the expected output: ${err.message}`, "error");
        if (save) {
          save.disabled = false;
          save.textContent = "Save case";
        }
      }
    });
  },

  async deleteCustomCase(idx) {
    const cases = state.currentQuestion?.test_cases;
    if (!cases?.[idx]) return;
    const ok = await confirmDialog({ title: "Delete this test case?", body: "Only your custom case is removed.", confirmLabel: "Delete", tone: "danger" });
    if (!ok) return;
    cases.splice(idx, 1);
    state.editingTestCaseIndex = null;
    TestcaseComponent.renderTestcasePanel(idx - 1);
  },

  resetTestCaseToDefault(idx) {
    const original = state.currentQuestion?.original_test_cases?.[idx];
    if (!original) return;
    Object.assign(state.currentQuestion.test_cases[idx], {
      input_data: clone(original.input_data),
      expected_output: clone(original.expected_output),
      is_edited: false
    });
    state.editingTestCaseIndex = null;
    TestcaseComponent.renderTestcasePanel(idx);
    showToast(`Case ${idx + 1} restored`);
  },

  async addNewCustomCase() {
    const q = state.currentQuestion;
    if (!q) return;
    const cases = casesOfQuestion();
    const number = cases.filter(c => c.category === "custom").length + 1;
    const sample = clone(q.sample_data || {});
    const custom = {
      test_case_id: `custom_${Date.now()}`,
      category: "custom",
      description: `Custom ${number}`,
      input_data: sample,
      expected_output: [],
      is_edited: true
    };
    if (q.test_cases) q.test_cases.push(custom);
    else q.test_cases = [custom];
    const idx = q.test_cases.length - 1;
    state.editingTestCaseIndex = idx;
    TestcaseComponent.renderTestcasePanel(idx);

    try {
      const derived = await Engine.deriveExpectedOutput(q.slug, sample);
      if (derived.success) custom.expected_output = derived.expected_output;
    } catch (err) {
      console.warn("Could not derive expected output:", err);
    }
  },

  resetConsole() {
    state.testResults = null;
    state.activeTestCaseIndex = 0;
    state.editingTestCaseIndex = null;
    resultIndex = 0;
    setBodyView("result");
    TestcaseComponent.renderIdle();
    TestcaseComponent.renderTestcasePanel(0);
  }
};

/**
 * Contribution Model
 * Repository links, pre-filled GitHub issue URLs and the parser that turns the
 * question builder's plain-text input into the questions/*.json shape.
 * Nothing here sends data anywhere: links only open when the user clicks them,
 * and the history of drafts taken to GitHub stays in this browser.
 */

export const REPO_URL = "https://github.com/vipulSP2108/MyBench";

const MAX_URL = 7000;

export const TEMPLATES = { bug: "bug_report.md", proposal: "new_question_or_feature.md" };

export const LINKS = {
  repo: REPO_URL,
  issues: `${REPO_URL}/issues`,
  goodFirst: `${REPO_URL}/issues?q=${encodeURIComponent('is:issue is:open label:"good first issue"')}`,
  pulls: `${REPO_URL}/pulls`,
  guide: `${REPO_URL}/blob/main/CONTRIBUTING.md`,
  license: `${REPO_URL}/blob/main/LICENSE`,
  questionSource: (slug) => `${REPO_URL}/blob/main/questions/${encodeURIComponent(slug)}.json`
};

/** Returns a new-issue URL. `fits` is false when the body had to be left out. */
export function issueURL({ title, body, template }) {
  const build = (b) => {
    const params = new URLSearchParams({ title, body: b });
    // Templates apply their labels for every user; a `labels` parameter needs repo permissions
    if (template) params.set("template", template);
    return `${REPO_URL}/issues/new?${params.toString()}`;
  };
  const url = build(body);
  if (url.length <= MAX_URL) return { url, fits: true };
  return { url: build("_Paste the copied content here._"), fits: false };
}

const HISTORY_KEY = "sqlmaster_contributions";

/**
 * Drafts this browser handed to GitHub, newest first. We can't know whether they
 * were posted. Only repository links survive, since backups can be hand-edited.
 */
export function contributionHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(list) ? list.filter(item => String(item?.url).startsWith(`${REPO_URL}/`)) : [];
  } catch (e) {
    return [];
  }
}

export function recordContribution({ title, url }) {
  const others = contributionHistory().filter(item => item.title !== title);
  const list = [{ title, url, at: new Date().toISOString() }, ...others].slice(0, 20);
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); } catch (e) {}
}

export function clearContributionHistory() {
  localStorage.removeItem(HISTORY_KEY);
}

export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Splits on commas that are outside parentheses and double quotes. */
function splitCells(line) {
  const cells = [];
  let cur = "", depth = 0, quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; }
      else quoted = !quoted;
      continue;
    }
    if (!quoted && ch === "(") depth++;
    if (!quoted && ch === ")") depth--;
    if (ch === "," && !quoted && depth <= 0) { cells.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

const TYPE_RE = /^(INT|BIGINT|TINYINT|SMALLINT|VARCHAR|TEXT|DECIMAL|NUMERIC|FLOAT|DOUBLE|BOOLEAN|DATETIME|DATE|TIME|TIMESTAMP)(\([\d\s,]+\))?$/i;

function coerce(cell, type) {
  if (cell === "" || cell.toUpperCase() === "NULL") return null;
  if (/INT|DECIMAL|NUMERIC|FLOAT|DOUBLE/i.test(type) && !isNaN(Number(cell))) return Number(cell);
  return cell;
}

/**
 * Parses blocks separated by blank lines:
 *   table_name: column TYPE, column TYPE
 *   value, value
 */
export function parseTables(text) {
  const blocks = String(text || "").replace(/\r/g, "").split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  if (!blocks.length) throw new Error("Add at least one table.");
  const tables = [];
  const data = {};

  blocks.forEach(block => {
    const [head, ...rowLines] = block.split("\n").map(l => l.trim()).filter(Boolean);
    const m = head.match(/^([A-Za-z_]\w*)\s*:\s*(.+)$/);
    if (!m) throw new Error(`"${head}" should look like:  orders: order_id INT, total DECIMAL(10,2)`);
    const name = m[1];
    if (data[name]) throw new Error(`Table "${name}" is listed twice.`);

    const columns = splitCells(m[2]).map(def => {
      const c = def.match(/^([A-Za-z_]\w*)\s+(.+)$/);
      if (!c || !TYPE_RE.test(c[2].trim())) throw new Error(`Table "${name}": "${def}" needs a column name and a MySQL type.`);
      return { column_name: c[1], data_type: c[2].trim().toUpperCase() };
    });

    data[name] = rowLines.map((line, i) => {
      const cells = splitCells(line);
      if (cells.length !== columns.length) {
        throw new Error(`Table "${name}", row ${i + 1}: expected ${columns.length} values, found ${cells.length}.`);
      }
      return Object.fromEntries(columns.map((c, j) => [c.column_name, coerce(cells[j], c.data_type)]));
    });
    tables.push({ table_name: name, columns });
  });

  return { tables, data };
}

/** Test cases the repository checks require, by difficulty (kept in step with test_quality_gates.py). */
export const MIN_TEST_CASES = { Easy: 4, Medium: 5, Hard: 6 };

/** The same tables with no rows: the edge case every question needs. */
export function emptyInput(parsed) {
  return Object.fromEntries(parsed.tables.map(t => [t.table_name, []]));
}

export function buildQuestion(form, parsed, expected, emptyExpected = null) {
  const slug = slugify(form.title);
  const tags = form.tags.split(",").map(slugify).filter(Boolean);
  return {
    question_id: `q_${slug.replace(/-/g, "_")}`,
    slug,
    title: form.title.trim(),
    difficulty: form.difficulty,
    company: form.company.trim() || "General",
    premium: false,
    question: form.statement.trim(),
    notes: [],
    tables: parsed.tables,
    sample_data: parsed.data,
    sample_output: expected,
    reference_sql: form.sql.trim(),
    tags,
    test_cases: [{
      test_case_id: "tc_1_baseline",
      description: "Baseline sample data",
      input_data: parsed.data,
      expected_output: expected,
      category: "normal"
    }, ...(emptyExpected ? [{
      test_case_id: "tc_2_empty_tables",
      description: "Every table is empty",
      input_data: emptyInput(parsed),
      expected_output: emptyExpected,
      category: "edge"
    }] : [])],
    order_sensitive: form.orderSensitive,
    expected_output: expected
  };
}

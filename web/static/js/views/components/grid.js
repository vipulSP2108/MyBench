/**
 * Result grid: the one way rows are drawn anywhere in the app.
 */

import { escapeHTML } from "../../utils.js";

const cellText = (value) => {
  if (value === null || value === undefined) return `<span class="null-val">NULL</span>`;
  if (typeof value === "object") return escapeHTML(JSON.stringify(value));
  return escapeHTML(String(value));
};

/**
 * `types` maps column name to a SQL type shown under the header.
 * `marks` highlights differences: { cols:Set(lowercase), rows:Set(index), cells:Set("row:col") }.
 */
export function gridHTML(rows, { columns, types, marks, limit = 200 } = {}) {
  const cols = columns?.length ? columns : rows?.length ? Object.keys(rows[0]) : [];
  if (!cols.length) return `<div class="grid-wrap"><div class="grid-empty">No rows</div></div>`;

  // Right-align numbers, going by the declared type when there is one
  const numeric = cols.map(c => types?.[c]
    ? /^(tiny|small|medium|big)?int|decimal|numeric|float|double/i.test(types[c])
    : (rows || []).some(r => typeof r[c] === "number") &&
      (rows || []).every(r => r[c] === null || r[c] === undefined || typeof r[c] === "number"));

  const head = cols.map((c, i) => {
    const cls = [numeric[i] ? "num" : "", marks?.cols?.has(c.toLowerCase()) ? "diff-col" : ""].join(" ").trim();
    return `<th scope="col" class="${cls}">${escapeHTML(c)}${types?.[c] ? `<small>${escapeHTML(types[c])}</small>` : ""}</th>`;
  }).join("");

  const body = (rows || []).slice(0, limit).map((row, r) => {
    const cells = cols.map((c, i) => {
      const cls = [numeric[i] ? "num" : "", marks?.cells?.has(`${r}:${c.toLowerCase()}`) ? "diff-cell" : ""].join(" ").trim();
      return `<td class="${cls}">${cellText(row[c])}</td>`;
    }).join("");
    return `<tr class="${marks?.rows?.has(r) ? "diff-row" : ""}">${cells}</tr>`;
  }).join("");

  const more = (rows?.length || 0) > limit ? `<div class="grid-empty">Showing ${limit} of ${rows.length} rows</div>` : "";
  const none = rows?.length ? "" : `<div class="grid-empty">No rows</div>`;
  return `<div class="grid-wrap"><table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${none}${more}</div>`;
}

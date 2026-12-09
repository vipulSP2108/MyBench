/**
 * Community Data
 * Contributors and question history, generated from this repository's git log
 * by scripts/export_community.py. Nothing is requested from third parties.
 */

let pending = null;

export function loadCommunity() {
  if (!pending) {
    pending = fetch("data/community.json")
      .then(res => (res.ok ? res.json() : null))
      .catch(() => null);
  }
  return pending;
}

export function initials(name) {
  const parts = String(name || "?").replace(/[^\p{L}\p{N} ]+/gu, " ").trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || "?").slice(0, 2)).toUpperCase();
}

/** Stable hue per name so each contributor keeps the same avatar colour. */
export function hueOf(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

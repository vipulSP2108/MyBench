/**
 * Small inline icons and marks shared by several views.
 */

const svg = (size, body, extra = "") =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

export const ICONS = {
  check: (s = 12) => svg(s, `<path d="M20 6 9 17l-5-5"/>`, `style="stroke-width:3"`),
  cross: (s = 12) => svg(s, `<path d="M18 6 6 18M6 6l12 12"/>`, `style="stroke-width:3"`),
  dot: (s = 8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="10"/></svg>`,
  arrow: (s = 14) => svg(s, `<path d="M5 12h14M12 5l7 7-7 7"/>`),
  note: (s = 14) => svg(s, `<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>`),
  table: (s = 14) => svg(s, `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>`),
  bulb: (s = 14) => svg(s, `<path d="M9 18h6M10 22h4M15 14c.2-1 .7-1.7 1.5-2.5A6 6 0 1 0 6 8c0 1 .2 2.2 1.5 3.5.8.8 1.3 1.5 1.5 2.5"/>`),
  external: (s = 12) => svg(s, `<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>`)
};

export function starIcon(filled, size = 15) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.800 21l1.200-6.800-5-4.900 6.900-1z"/></svg>`;
}

/** Square status mark: "solved" | "attempted" | "". */
export function statusMark(status) {
  const label = status === "solved" ? "Solved" : status === "attempted" ? "Attempted" : "Not started";
  const glyph = status === "solved" ? ICONS.check(11) : status === "attempted" ? ICONS.dot(6) : "";
  return `<span class="status-mark ${status}" title="${label}"><span class="sr-only">${label}</span>${glyph}</span>`;
}

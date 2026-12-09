/**
 * Confirmation dialog used in place of window.confirm / alert / prompt,
 * so destructive actions look and behave the same everywhere.
 */

import { el } from "../../utils.js";

let resolver = null;
let lastFocus = null;

function finish(value) {
  const modal = el("confirm-modal");
  if (modal) modal.hidden = true;
  const done = resolver;
  resolver = null;
  lastFocus?.focus?.();
  done?.(value);
}

/**
 * Resolves true when confirmed. `requireText` makes the user type a word first.
 * Pass an empty `cancelLabel` for a plain notice.
 */
export function confirmDialog({ title, body = "", confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "primary", requireText = "" }) {
  const modal = el("confirm-modal");
  if (!modal) return Promise.resolve(false);
  if (resolver) finish(false);
  lastFocus = document.activeElement;

  const ok = el("confirm-ok");
  const cancel = el("confirm-cancel");
  const input = el("confirm-input");
  el("confirm-title").textContent = title;
  el("confirm-body").textContent = body;
  ok.textContent = confirmLabel;
  ok.className = `btn-md ${tone === "danger" ? "btn-danger" : "btn-primary"}`;
  ok.disabled = !!requireText;
  cancel.textContent = cancelLabel;
  cancel.hidden = !cancelLabel;
  el("confirm-field").hidden = !requireText;
  el("confirm-require").textContent = requireText;
  input.value = "";
  input.oninput = () => { ok.disabled = input.value.trim() !== requireText; };

  modal.hidden = false;
  (requireText ? input : tone === "danger" && cancelLabel ? cancel : ok).focus();
  return new Promise(resolve => { resolver = resolve; });
}

export function initDialog() {
  const modal = el("confirm-modal");
  if (!modal) return;
  el("confirm-ok").addEventListener("click", () => finish(true));
  el("confirm-cancel").addEventListener("click", () => finish(false));
  modal.addEventListener("mousedown", (e) => { if (e.target === modal) finish(false); });

  // Registered before the global shortcuts so keys don't leak to the page behind
  window.addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    e.stopImmediatePropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    } else if (e.key === "Enter" && document.activeElement === el("confirm-input") && !el("confirm-ok").disabled) {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Tab") {
      const items = Array.from(modal.querySelectorAll("button, input")).filter(n => !n.disabled && n.offsetParent);
      const next = (items.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + items.length) % items.length;
      e.preventDefault();
      items[next]?.focus();
    }
  }, true);
}

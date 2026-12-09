/**
 * Shared DOM and Formatting Utilities
 */

export function el(id) {
  return document.getElementById(id);
}

export function escapeHTML(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function formatBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

let toastTimer = null;

/** `tone` "error" keeps the message up longer and colours it. */
export function showToast(msg, tone = "") {
  const toast = el("toast-notification");
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = msg;
  toast.className = tone === "error" ? "toast error" : "toast";
  toast.style.display = "block";
  requestAnimationFrame(() => toast.classList.add("visible"));
  toastTimer = setTimeout(() => {
    toast.classList.remove("visible");
    toastTimer = setTimeout(() => { toast.style.display = "none"; }, 250);
  }, tone === "error" ? 4200 : 2400);
}

/** "12 Mar 2026" from an ISO date or Date. */
export function formatDate(value) {
  // A bare YYYY-MM-DD would parse as UTC and can show as the previous day
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  return isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

import { api, ApiError } from "./api";

/** Answers of the server are known to it already; the rest here is noise of the browser or of its extensions. */
function expected(error: unknown): boolean {
  if (error instanceof ApiError) return true;
  if (!(error instanceof Error)) return error === undefined || error === null;
  return error.name === "AbortError" || error.message.startsWith("ResizeObserver loop") || /(chrome|moz|safari-web)-extension:/.test(error.stack ?? "");
}

const sent = new Set<string>();

/** Tells the administrators about a failure in this browser. Stays on our own server; sends no search terms or data. */
export function reportError(error: unknown): void {
  if (expected(error)) return;
  const kind = error instanceof Error ? error.name : "Error";
  const message = error instanceof Error ? error.message : String(error);
  const key = `${kind}: ${message}`;
  if (sent.has(key)) return; // a component that fails on every draw is one failure
  sent.add(key);
  const body = { kind: kind.slice(0, 100) || "Error", message: message.slice(0, 1000), trace: error instanceof Error ? (error.stack ?? "").slice(0, 8000) : "", path: window.location.pathname.slice(0, 300) };
  api("/errors/browser", { method: "POST", body }).catch(() => undefined);
}

const RELOADED = "nexus.reloaded";

/** After an update of the site the files of the earlier version are gone: load the new one, once. */
export function reloadForUpdate(now = Date.now()): boolean {
  try {
    if (now - Number(sessionStorage.getItem(RELOADED) ?? 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED, String(now));
  } catch {
    return false; // without storage a second failure could not be told from the first
  }
  window.location.reload();
  return true;
}

export function watchErrors(): void {
  window.addEventListener("error", (e) => reportError(e.error));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
  window.addEventListener("vite:preloadError", (e) => {
    if (reloadForUpdate()) e.preventDefault();
  });
}

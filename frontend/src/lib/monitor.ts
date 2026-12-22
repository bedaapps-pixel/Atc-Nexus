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

/** Whether the server has another version of the site than the one that is open. */
async function siteChanged(): Promise<boolean> {
  const open = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute("src");
  const answer = await fetch("/index.html", { cache: "no-store" });
  return !!open && answer.ok && !(await answer.text()).includes(open);
}

/** At most once a minute, so that a site that stays broken shows its error instead of reloading for ever. */
function reloadOnce(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch {
    return false; // without storage a second failure could not be told from the first
  }
  window.location.reload();
  return true;
}

/** Reads the file of a screen. After an update of the site the files of the earlier version are gone: then the new one is loaded. */
export async function loadFile<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    const changed = await siteChanged().catch(() => {
      throw new ApiError(0, "network", "Cannot reach the server. Check the connection and try again.");
    });
    if (changed && reloadOnce()) return new Promise<never>(() => undefined); // the page is going away
    throw error;
  }
}

export function watchErrors(): void {
  window.addEventListener("error", (e) => reportError(e.error));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
}

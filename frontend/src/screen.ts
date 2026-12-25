/** The whole screen, out of a press alone: a browser gives it for nothing else. One that refuses shows the page in its window. */
export const fillScreen = () => void document.documentElement.requestFullscreen?.().catch(() => undefined);

const KEPT = "nexus.screen";
/** What was chosen for this screen. It stays with the browser and not with the account, as other settings do (own.ts): the television and the desk of one person want different things. */
export function keptHere(): Record<string, unknown> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEPT) ?? "{}");
    return kept && typeof kept === "object" ? { ...kept } : {};
  } catch {
    return {};
  }
}
export function keepHere(chosen: object) {
  try {
    localStorage.setItem(KEPT, JSON.stringify(chosen));
  } catch {
    // A browser that keeps nothing begins afresh the next time.
  }
}

/**
 * Nexus with made-up answers and every page switched on: `npm run made`, then an address such as
 * http://localhost:5173/orders?made=slow,reads. The scenes are in server.ts, and hold until `?made=` takes them away.
 * /parts shows the shared parts by themselves.
 */
import { SCENES, pretend, type Scene } from "./server";

const KEY = "made";
const asked = new URLSearchParams(location.search).get(KEY);
if (asked !== null) sessionStorage.setItem(KEY, asked);
const scenes = (sessionStorage.getItem(KEY) ?? "").split(",").filter((s): s is Scene => s in SCENES);
if (asked !== null) {
  const rest = new URL(location.href);
  rest.searchParams.delete(KEY);
  history.replaceState(null, "", rest);
}
window.fetch = pretend(...scenes);
if (scenes.includes("nocopy")) Object.defineProperty(navigator, "clipboard", { value: undefined });
console.info(`Made-up answers: ${scenes.join(", ") || "everything there"}. Scenes for ?made= :`, SCENES);

void (location.pathname === "/parts" ? import("./Parts") : import("../main"));

import { useState, useSyncExternalStore } from "react";

/** Which of the two drawings is in sight. The page itself knows nothing of it but this. */
export type Way = "answers" | "weeks";
const q = new URLSearchParams(location.search);
let way: Way = q.get("way") === "weeks" ? "weeks" : "answers";
const hear = new Set<() => void>();
export const useWay = () => useSyncExternalStore((f) => (hear.add(f), () => void hear.delete(f)), () => way);
const setWay = (w: Way) => { way = w; hear.forEach((f) => f()); };
export const start = q.get("at") ?? "/overview";
export const many = Number(q.get("many") ?? 1);

export function DrawingBar() {
  const now = useWay();
  const [dark, setDark] = useState(false);
  if (q.has("bare")) return null;
  const theme = () => { setDark(!dark); document.dispatchEvent(new CustomEvent("dr-theme", { detail: dark ? "light" : "dark" })); };
  return (
    <div className="dr-bar" dir="rtl" lang="ar">
      <span className="dr-said">رسمة، وكل الأرقام وهمية</span>
      <button type="button" aria-pressed={now === "answers"} onClick={() => setWay("answers")}>١. مين يفك الأوامر</button>
      <button type="button" aria-pressed={now === "weeks"} onClick={() => setWay("weeks")}>٢. أسبوع بأسبوع</button>
      <button type="button" onClick={theme}>{dark ? "فاتح" : "غامق"}</button>
    </div>
  );
}

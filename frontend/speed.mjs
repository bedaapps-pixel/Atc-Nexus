// npm run speed -- http://localhost:8020 [part of a name]: how long somebody waits, on a trial copy with the files of a whole plant.
// The ninth of ten in order, and the first apart. From skills/hadi/speed.md of Hadi; the last two are Nexus' own: a list that is moved.
/* global console, document, performance, process, requestAnimationFrame, window */
import { chromium } from "@playwright/test";

const [base, only = ""] = process.argv.slice(2);
const name = process.env.NEXUS_NAME ?? "ann";
const password = process.env.NEXUS_PASSWORD;
if (!base || !password) throw new Error("NEXUS_PASSWORD=… npm run speed -- http://localhost:8020");

/** The first row holds a figure, and the opening mark has gone. */
const rows = () => /\d/.test(document.querySelector(".nx-list tbody tr[data-row] th")?.textContent ?? "") && !document.querySelector(".nx-curtain")?.checkVisibility({ opacityProperty: true, visibilityProperty: true });
const count = () => document.querySelector(".nx-list table")?.getAttribute("aria-rowcount");
const MATERIALS = "/materials?view=all&months=12";
const ORDERS = "/orders?view=all&months=12";
const opens = (at) => [(p) => p.goto("about:blank"), (p) => p.goto(base + at, { waitUntil: "commit" }), rows];
const searches = (at, word) => [
  async (p) => {
    await p.goto(base + at);
    await p.waitForFunction(rows);
    await p.getByRole("searchbox").first().focus();
    await p.evaluate((n) => { window.before = n; }, await p.evaluate(count));
  },
  (p) => p.keyboard.type(word),
  () => {
    const now = document.querySelector(".nx-list table")?.getAttribute("aria-rowcount");
    return Boolean(now) && now !== window.before && Boolean(document.querySelector(".nx-list tbody tr[data-row] th"));
  },
];
const waits = {
  "Open Material Explorer": opens(MATERIALS),
  "Open MO Readiness": opens(ORDERS),
  "Search Material Explorer": searches(MATERIALS, "copper"),
  "Search MO Readiness": searches(ORDERS, "00"),
};
const moved = { "Move Material Explorer": MATERIALS, "Move MO Readiness": ORDERS };

const tell = (what, [first, ...ten]) => console.log(`${what}: ${ten.sort((a, b) => a - b)[8]} ms, the first ${first} ms`);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(base);
await page.getByLabel("User name").fill(name);
await page.getByLabel("Password", { exact: true }).fill(password);
await page.keyboard.press("Enter");
await page.waitForURL(/overview/);
await page.waitForTimeout(2500);
await page.keyboard.press("Escape"); // What's new

for (const [what, [before, act, seen]] of Object.entries(waits)) {
  if (!what.includes(only)) continue;
  const times = [];
  for (let i = 0; i < 11; i++) {
    await before(page);
    if (await page.evaluate(seen)) throw new Error(`${what}: it stands there before the press`);
    const start = performance.now();
    await act(page);
    await page.waitForFunction(seen);
    times.push(Math.round(performance.now() - start));
  }
  tell(what, times);
}
// Ten turns of the wheel: for how long no new picture came.
for (const [what, at] of Object.entries(moved)) {
  if (!what.includes(only)) continue;
  await page.goto(base + at);
  await page.waitForFunction(rows);
  await page.waitForTimeout(1500);
  const box = await page.locator(".nx-list .hd-scroll").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const times = [];
  for (let i = 0; i < 11; i++) {
    await page.evaluate(() => {
      window.held = 0;
      const mine = (window.looks = {}); // one that did not see the end in time stops when the next begins
      let last = performance.now();
      const look = () => {
        if (window.looks !== mine) return;
        const now = performance.now();
        if (now - last > 25) window.held += now - last - 1000 / 60;
        last = now;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    for (let turn = 0; turn < 10; turn++) {
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(250);
    times.push(Math.round(await page.evaluate(() => { window.looks = null; return window.held; })));
  }
  tell(what, times);
}
await browser.close();

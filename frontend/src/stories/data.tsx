import { daysBetween } from "hadi-ui";
import { to } from "../addresses";
import { pairs } from "../api/pairs";
import { Files } from "../Models";
import { isOn } from "../switches";
import { DAYS, FINDING, GROUPS, MATERIALS, ORDERS } from "../words";
import { DATA_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Rows, story, Strip } from "./kit";

const FILES = '[aria-label="New files"]';
const FOUND = '.hd-section:has([aria-label="Findings in the files"])';
/** How many needs somebody still has to look at. */
type Answer = number;
export const ofData = story<Answer>({
  sign: <Files />,
  read: async ({ revision }) => (isOn("twice") ? (await pairs(revision)).toLook : 0),
  tell(twice, of) {
    const { plan, active, user, format } = of;
    const { asks, now, means, decide } = SAYS;
    const { orders, materials, conditions, against } = active.summary;
    const days = Math.max(0, daysBetween(active.cutoff, plan.today));
    const old = days > plan.staleAfter;
    // As on the page: files that wait for this person are looked at before those in use.
    const ready = plan.upload?.state === "ready" && plan.upload.mine !== false && user.mayPublish ? plan.upload : null;
    const matter = Object.entries((ready ?? active).summary.findings).filter(([kind, n]) => n > 0 && FINDING[kind]?.matters).sort((a, b) => b[1] - a[1]);
    const places = matter.reduce((sum, [, n]) => sum + n, 0);
    const waits = ready?.tooOld ? null : ready;
    return {
      asks: {
        lit: [".nx-plan"],
        title: days ? asks.title(format.count(days, DAYS)) : asks.today,
        text: `${asks.text}${old ? ` ${asks.old}` : ""}`,
        drawn: <Strip parts={old ? [{ id: "old", part: "late", n: days, label: asks.passed }] : [{ id: "passed", part: "covered", n: days, label: asks.passed }, { id: "left", part: "ready", n: plan.staleAfter - days, label: asks.left }]} />,
      },
      now: {
        lit: ['.hd-section:has(.nx-plan)'],
        title: now.title(format.count(orders, ORDERS), format.count(materials, MATERIALS)),
        text: against ? now.since(format.date(against.cutoff), against.newlyShort, against.noLongerShort, format.number) : now.text,
        drawn: <Rows rows={GROUPS.map((g) => ({ id: g.id, part: g.part, label: g.label, why: g.means, n: g.of.reduce((sum, c) => sum + conditions[c], 0) }))} />,
      },
      means: {
        title: places ? means.title(format.number(places), places) : means.none,
        text: places ? means.text : means.noneText,
        drawn: matter.length > 0 && <Rows rows={matter.map(([kind, n]) => ({ id: kind, part: "fix", n, label: FINDING[kind]!.label, why: FINDING[kind]!.means }))} />,
      },
      decide: decided(SAYS.next, [
        { id: "publish", part: "ready", n: waits ? 1 : 0, ...decide.publish(waits ? format.date(waits.cutoff) : ""), at: FILES },
        { id: "upload", part: "late", n: old && user.mayPublish && !waits ? days : 0, figure: format.count(days, DAYS), ...decide.upload, at: FILES },
        { id: "twice", part: "confirm", n: twice, ...decide.twice(twice), href: to.twice() },
        { id: "findings", part: "fix", n: places, ...decide.findings(places), at: FOUND },
        { id: "excluded", part: "none", n: plan.excluded, ...decide.excluded(plan.excluded), href: to.settings() },
      ]),
    };
  },
});

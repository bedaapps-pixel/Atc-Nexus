import { to } from "../addresses";
import { board, type Board } from "../api/board";
import type { Action } from "../api/buying";
import { overview, type Overview } from "../api/overview";
import { Transformer } from "../Models";
import { spanOf } from "../range";
import { MATERIALS, ORDERS } from "../words";
import { ACTIONS } from "../words/actions";
import { SPANS } from "../words/overview";
import { OVERVIEW_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Columns, Rows, story, type Of } from "./kit";

const KINDS = ["purchase", "expedite", "late", "hold"] as const;
/** The page has three periods, and a range of one's own. */
const period = ({ months, plan }: Of) => (typeof months !== "number" || SPANS.includes(months) ? months : plan.defaultMonths);

export const ofOverview = story<[Overview, Board]>({
  sign: <Transformer />,
  filters: ["group"],
  read: (of) => Promise.all([overview(of.revision, period(of), false, Infinity), board(of.revision, period(of))]),
  tell([{ orders, pairs, suppliers, below, cutoff, months: { materials } }, { plans }], of) {
    const { format } = of;
    const { asks, now, means, decide } = SAYS;
    const months = period(of);
    /** One month of orders is told with three of the materials. */
    const reach = spanOf(materials, cutoff);
    const ready = plans.map((p) => ({ cutoff: p.cutoff, n: Object.values(p.ready).reduce((sum, n) => sum + n, 0) }));
    const [before, last] = [ready.at(-2), ready.at(-1)];
    const ways = KINDS.filter((a) => pairs[a]).sort((a, b) => pairs[b] - pairs[a]);
    const [most] = ways;
    const deepest = Math.max(0, ...below);
    const peak = materials[below.indexOf(deepest)];
    const act = (a: Action) => to.procurement({ view: "material", action: a, months: reach });
    return {
      asks: {
        lit: [".nx-hero", ".nx-band"],
        title: before && last ? asks.title(before.n, last.n, format.number) : asks.first(format.number(orders.ready), format.count(orders.all, ORDERS)),
        text: before && last ? asks.text : asks.alone,
        drawn: ready.length > 1 && <Columns columns={ready.slice(-6).map((p, i, all) => ({ id: `${p.cutoff} ${i}`, label: format.dateShort(p.cutoff), n: p.n, part: i === all.length - 1 ? "ready" : "none" }))} />,
      },
      now: {
        lit: [".nx-band"],
        title: most ? now.title[most](pairs[most], format.number(pairs[most])) : now.none,
        text: most ? now.text : now.noneText,
        drawn: most && <Rows rows={ways.map((a) => ({ id: a, part: ACTIONS[a].part, n: pairs[a], label: ACTIONS[a].label, why: ACTIONS[a].means }))} />,
      },
      means: {
        title: deepest ? means.title(format.count(deepest, MATERIALS), deepest, format.month(peak)) : means.none,
        text: deepest ? means.text : means.noneText,
        drawn: deepest > 0 && <Columns columns={below.map((n, i) => ({ id: materials[i]!, label: format.monthShort(materials[i]), n, part: "short" }))} />,
      },
      decide: decided(SAYS.next, [
        { id: "late", part: "late", n: suppliers.count, ...decide.late(suppliers.count), href: to.procurement({ action: "late", months: reach }) },
        { id: "buy", part: "short", n: pairs.purchase, ...decide.buy(pairs.purchase), href: act("purchase") },
        { id: "expedite", part: "covered", n: pairs.expedite, ...decide.expedite(pairs.expedite), href: act("expedite") },
        { id: "verify", part: "confirm", n: pairs.verify, ...decide.verify, href: act("verify") },
        { id: "ready", part: "ready", n: orders.ready, ...decide.ready(orders.ready), href: to.orders({ view: "ready", months }) },
      ]),
    };
  },
});

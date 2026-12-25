import { to } from "../addresses";
import { board, weeks, type Board, type Weeks } from "../api/board";
import type { Action } from "../api/buying";
import { overview, type Overview } from "../api/overview";
import { Transformer } from "../Models";
import { MATERIALS, ORDERS } from "../words";
import { ACTIONS } from "../words/actions";
import { SPANS } from "../words/overview";
import { OVERVIEW_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Columns, dayOf, Rows, story, type Of } from "./kit";

const PART_OF = { purchase: "short", expedite: "covered", late: "late", hold: "none" } as const;
/** The page has three periods, and a range of one's own. */
const period = ({ months, plan }: Of) => (typeof months !== "number" || SPANS.includes(months) ? months : plan.defaultMonths);

export const ofOverview = story<[Overview, Board, Weeks]>({
  sign: <Transformer />,
  read: (of) => Promise.all([overview(of.revision, period(of)), board(of.revision, period(of)), weeks(of.revision, period(of))]),
  tell([{ orders, pairs, suppliers }, { plans }, time], of) {
    const { format } = of;
    const { asks, now, means, decide } = SAYS;
    const months = period(of);
    const ready = plans.map((p) => ({ cutoff: p.cutoff, n: Object.values(p.ready).reduce((sum, n) => sum + n, 0) }));
    const [before, last] = [ready.at(-2), ready.at(-1)];
    const ways = (Object.keys(PART_OF) as (keyof typeof PART_OF)[]).filter((a) => pairs[a]).sort((a, b) => pairs[b] - pairs[a]);
    const [most] = ways;
    const below = time.weeks.flatMap((w, i) => (time.below[i] === null || time.below[i] === undefined ? [] : [{ last: w.last, n: time.below[i], fresh: time.fresh[i] ?? 0 }]));
    const [peak, step] = [below.reduce((a, b) => (b.n > (a?.n ?? 0) ? b : a), below[0]), below.reduce((a, b) => (b.fresh > (a?.fresh ?? 0) ? b : a), below[0])];
    const act = (a: Action) => to.procurement({ view: "material", action: a, months });
    return {
      asks: {
        lit: [".nx-hero", ".nx-band"],
        title: before && last ? asks.title(before.n, last.n, format.number) : asks.first(format.number(orders.ready), format.count(orders.all, ORDERS)),
        text: asks.text,
        drawn: ready.length > 1 && <Columns format={format} columns={ready.slice(-6).map((p, i, all) => ({ id: `${p.cutoff} ${i}`, label: dayOf(format, p.cutoff), n: p.n, part: i === all.length - 1 ? "ready" : "none" }))} />,
      },
      now: {
        lit: [".nx-band", ".nx-over-cards"],
        title: most ? now.title[most](pairs[most], format.number(pairs[most])) : now.none,
        text: most ? now.text : now.noneText,
        drawn: most && <Rows format={format} rows={ways.map((a) => ({ id: a, part: PART_OF[a], n: pairs[a], label: ACTIONS[a].label, why: ACTIONS[a].means }))} />,
      },
      means: {
        title: peak?.n ? means.title(format.count(peak.n, MATERIALS), peak.n, format.date(peak.last)) : means.none,
        text: peak?.n ? `${means.text}${step?.fresh ? ` ${means.step(format.date(step.last), format.number(step.fresh))}` : ""}` : means.noneText,
        drawn: !!peak?.n && <Columns format={format} columns={below.map((w) => ({ id: w.last, label: dayOf(format, w.last), n: w.n, part: "short" }))} />,
      },
      decide: decided(of, SAYS.next, [
        { id: "late", part: "late", n: suppliers.count, ...decide.late(suppliers.count), href: to.procurement({ action: "late", months }) },
        { id: "buy", part: "short", n: pairs.purchase, ...decide.buy(pairs.purchase), href: act("purchase") },
        { id: "expedite", part: "covered", n: pairs.expedite, ...decide.expedite(pairs.expedite), href: act("expedite") },
        { id: "ready", part: "ready", n: orders.ready, ...decide.ready(orders.ready), href: to.orders({ view: "ready", months }) },
      ]),
    };
  },
});

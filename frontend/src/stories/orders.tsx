import { to } from "../addresses";
import { board, type Board, type Who } from "../api/board";
import { orders, type Orders } from "../api/orders";
import { answersOf, count, freedBy, nameOf, PARTS, partOf, type Part } from "../board";
import { Core } from "../Models";
import { ORDERS } from "../words";
import { VIEWS } from "../words/orders";
import { PART } from "../words/overview";
import { ORDERS_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Rows, story, Strip, type Of, type Tale } from "./kit";

const HELD: Part[] = ["short", "late", "confirm", "fix"];
/** The tab of a state in the bar of the page. */
const tabOf = (id: string) => `.nx-views [role="tab"]:nth-child(${VIEWS.findIndex((v) => v.id === id) + 1})`;

/** How many orders are in each part. */
export const partsOf = (b: Board, rows = b.orders.n.map((_, i) => i)) => Object.fromEntries(PARTS.map((p) => [p, count(rows, (i) => partOf(b, i) === p)])) as Record<Part, number>;

function tell([b, { rows: list }]: [Board, Orders], of: Of): Tale {
  const { months, format } = of;
  const { asks, now, means, decide } = SAYS;
  const rows = b.orders.n.map((_, i) => i);
  const says = (n: number) => format.count(n, ORDERS);
  const parts = partsOf(b, rows);

  const held = HELD.filter((p) => parts[p]).sort((x, y) => parts[y] - parts[x]);
  const holds = held.reduce((sum, p) => sum + parts[p], 0);
  const worst = held[0];

  const answers = answersOf(b, rows);
  const first = answers[0];
  const three = freedBy(b, rows, new Set(answers.slice(0, 3).map((a) => a.at))).length;
  const called = (who: Who) => (who.material ? means.buyName(who.material.code) : nameOf(who));
  /** Its delivery has a day, and that day is too late. */
  const dated = (who: Who) => !who.kinds.includes("confirm");

  const [come, old] = [list.filter((r) => r.status === "ready" && r.passed !== null).length, list.filter((r) => r.old).length];
  const buys = first?.who.material;
  return {
    asks: {
      lit: [".nx-views"],
      title: asks.title(parts.ready, says(rows.length), rows.length),
      text: asks.text(holds, format.number(holds)) + (parts.covered ? asks.after(parts.covered, format.number(parts.covered)) : ""),
      drawn: rows.length > 0 && <Strip format={format} parts={PARTS.map((part) => ({ id: part, part, n: parts[part], label: HELD.includes(part) ? now.label(part) : PART[part].label }))} />,
    },
    now: {
      lit: [worst ? tabOf(worst === "confirm" || worst === "fix" ? "data" : worst) : ".nx-views"],
      title: worst ? now.title[worst](says(parts[worst]), parts[worst]) : now.none,
      text: worst ? (held.length === 1 ? now.only : now.text(says(holds))) : now.noneText,
      drawn: worst && <Rows format={format} rows={held.map((p) => ({ id: p, part: p, n: parts[p], label: now.label(p), why: now.why[p] }))} />,
    },
    means: {
      lit: ['.nx-list th:has([aria-label="Filter: What holds it"])', ".nx-list"],
      title: !first ? means.none : !first.frees ? means.many : buys ? means.buy(buys.code, says(first.frees)) : means.title(nameOf(first.who), says(first.frees)),
      text: !first ? means.noneText : !first.frees ? means.manyText : `${means.text}${answers.length > 2 ? ` ${means.three(says(three))}` : ""}`,
      drawn: first && <Rows format={format} rows={answers.slice(0, 5).map((a) => ({ id: a.who.key, n: a.holds, free: a.frees, label: called(a.who) }))} />,
    },
    decide: decided(of, SAYS.next, [
      { id: "start", part: "ready", n: come, ...decide.start(come), href: to.orders({ view: "ready", start: "come", months }) },
      ...(!first?.frees ? [] : buys
        ? [{ id: "buy", part: "short" as const, n: first.frees, ...decide.buy(buys.code, first.frees), href: buys.here ? to.procurement({ view: "material", action: "purchase", months, q: buys.code }) : to.material(buys, months) }]
        : [{ id: "ask", part: dated(first.who) ? "late" as const : "confirm" as const, n: first.frees, ...decide.ask(nameOf(first.who), dated(first.who), first.frees), href: to.supplier(first.who.key, months) }]),
      { id: "short", part: "short", n: parts.short, ...decide.short, href: to.procurement({ view: "material", action: "purchase", months }) },
      { id: "old", part: "none", n: old, ...decide.old(old), href: to.orders({ view: "all", start: "old", months }) },
      { id: "fix", part: "fix", n: parts.fix, ...decide.fix(format.number(parts.fix + parts.confirm)), href: to.orders({ view: "data", months }) },
    ]),
  };
}
export const ofOrders = story<[Board, Orders]>({ sign: <Core />, read: ({ revision, months }) => Promise.all([board(revision, months), orders(revision, months)]), tell });

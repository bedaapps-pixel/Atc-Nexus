import { to } from "../addresses";
import { keyOf, materials, type ActionKind, type MaterialRow, type Materials } from "../api/materials";
import type { Part } from "../board";
import { Months } from "../Models";
import { inList } from "../quantity";
import { DO } from "../words/materials";
import { PLAN_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { reaching } from "../range";
import { Columns, Rows, story, type Of } from "./kit";

const PART_OF: Record<ActionKind, Part> = { check: "fix", buy: "short", advance: "covered", confirm: "late", hold: "none" };
/** The page always begins with the month of the files, and goes on to the end of a range. */
const upTo = ({ months, active }: Of) => reaching(months, active.cutoff);
/** Null as soon as one of them is not known. */
const sum = (all: (number | null)[]) => all.reduce<number | null>((s, q) => (s === null || q === null ? null : s + q), 0);

export const ofPlan = story<Materials>({
  sign: <Months />,
  filters: (get) => (get("open") ? [] : ["q", "mark"]),
  read: (of) => materials(of.revision, upTo(of)),
  tell({ rows, months: firsts }, of) {
    const { format } = of;
    const { asks, now, means, decide } = SAYS;
    const months = upTo(of);
    const here = rows.find((r) => keyOf(r) === of.open);
    /** The one that is open, else the one that most orders wait for of those that run short. */
    const one = here ?? rows.filter((r) => r.conditions.includes("short")).sort((a, b) => (b.waiting ?? 0) - (a.waiting ?? 0))[0] ?? rows[0];
    if (!one) return { asks: { title: asks.none, text: "" }, now: { title: now.none, text: "" }, means: { title: means.none, text: "" }, decide: decided(SAYS.next, []) };
    const qtyOf = (q: number | null) => `${inList(q)} ${one.uom}`;
    const [demand, incoming] = [sum(one.demand), sum(one.incoming)];
    const falls = one.balances.findIndex((b) => b !== null && b < 0);
    const hangs = one.hangs.indexOf(true);
    const known = one.balances.flatMap((b, i) => (b === null ? [] : [{ b, m: firsts[i]!, hangs: one.hangs[i] }]));
    const until = format.month(firsts.at(-1));
    const place = (r: MaterialRow) => to.procurement({ view: "material", open: keyOf(r), months });
    return {
      asks: {
        lit: here ? [".nx-page .hd-facts", ".nx-page .hd-section"] : [".nx-list"],
        title: asks.title(one.code, qtyOf(one.opening)),
        text: `${one.name}. ${here ? "" : `${one.conditions.includes("short") ? asks.why : asks.any} `}${asks.text}`,
        drawn: <Rows rows={([["onHand", one.onHand, "none"], ["held", one.held, "late"], ["opening", one.opening, "ready"]] as const).map(([id, q, part]) => ({ id, part, n: Math.max(0, q ?? 0), figure: qtyOf(q), label: asks.rows[id] }))} />,
      },
      now: {
        title: now.title(qtyOf(demand), qtyOf(incoming)),
        text: now.text(until),
        drawn: <Rows rows={[{ id: "demand", part: "confirm", n: demand ?? 0, figure: qtyOf(demand), label: now.demand }, { id: "incoming", part: "covered", n: incoming ?? 0, figure: qtyOf(incoming), label: now.incoming }, ...(one.credit ? [{ id: "credit", part: "late" as const, n: one.credit, figure: qtyOf(one.credit), label: now.late }] : [])]} />,
      },
      means: {
        title: !known.length ? means.unknown : falls < 0 ? (hangs < 0 ? means.lasts(until) : means.hangs) : means.falls(format.month(firsts[falls])),
        text: !known.length ? means.unknownText : falls < 0 ? (hangs < 0 ? means.lastsText : means.hangsText(format.month(firsts[hangs]))) : `${means.fallsText(qtyOf(one.balances.at(-1) ?? null), until)}${known.some((k) => k.hangs && k.b >= 0) ? ` ${means.orange}` : ""}`,
        drawn: known.length > 0 && <Columns columns={known.map(({ b, m, hangs }) => ({ id: m, label: format.monthShort(m), n: b, figure: inList(b), part: b < 0 ? "short" : hangs ? "late" : "ready" }))} />,
      },
      decide: decided(SAYS.next, [
        ...one.actions.filter((a) => a.qty !== 0).map(({ kind, qty }) => ({ id: kind, part: PART_OF[kind], n: 1, figure: kind === "check" || qty === null ? "!" : qtyOf(qty), says: decide[kind](one.code), why: DO[kind].means, href: kind === "check" ? to.material(one, months) : place(one) })),
        { id: "waiting", part: "none", n: one.waiting ?? 0, ...decide.waiting(one.waiting ?? 0), href: to.waiting(one, months) },
      ]),
    };
  },
});

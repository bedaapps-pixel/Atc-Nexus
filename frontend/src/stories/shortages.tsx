import { to } from "../addresses";
import { keyOf, shortages, type ShortageRow, type Shortages, type ToDo } from "../api/materials";
import type { Part } from "../board";
import { Gap } from "../Models";
import { MATERIALS, ORDERS } from "../words";
import { ACTIONS, FIRST, inTurn, TO_DO } from "../words/actions";
import { SHORTAGES_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { monthsOf } from "../parts";
import { Rows, story, Strip, type Of } from "./kit";

/** Whose turn it is, by what weighs most of all that a material needs. */
const TURNS: { id: keyof typeof SAYS.means.turns; part: Part; of: ToDo[] }[] = [
  { id: "buy", part: "short", of: ["purchase"] },
  { id: "call", part: "late", of: ["expedite", "late"] },
  { id: "quality", part: "none", of: ["hold"] },
  { id: "files", part: "fix", of: ["data", "verify"] },
];
const LINKED = Object.keys(ACTIONS) as (keyof typeof ACTIONS)[];
/** The page always begins with the month of the files. */
const monthsHere = ({ get, plan }: Of) => monthsOf(get("months"), plan);

export const ofShortages = story<Shortages>({
  sign: <Gap />,
  filters: ["q", "category", "group", "sec", "action", "mark"],
  read: (of) => shortages(of.revision, monthsHere(of)),
  tell({ rows: every, lateUnasked }, of) {
    const { format } = of;
    const { asks, now, means, decide } = SAYS;
    const months = monthsHere(of);
    const rows = every.filter((r) => r.actions.length);
    const first = (r: ShortageRow) => inTurn(r.actions)[0]!.kind;
    const many = (kinds: ToDo[]) => rows.filter((r) => kinds.includes(first(r))).length;
    // The server has them by how many orders they affect.
    const worst = rows.filter((r) => r.waiting);
    /** As Procurement counts them: there the late ones that no order asks for stand too. */
    const under = (a: ToDo) => rows.filter((r) => r.actions.some((x) => x.kind === a)).length + (a === "late" ? lateUnasked : 0);
    const [buy, call] = [many(["purchase"]), many(["expedite", "late"])];
    const soon = rows.filter((r) => first(r) === "purchase" && r.first).map((r) => r.first!).sort()[0];
    const [top] = worst;
    const same = worst.filter((r) => r.waiting === top?.waiting).length;
    return {
      asks: {
        lit: [".hd-pagebar-views"],
        title: !every.length ? asks.nobody : asks.title(rows.length, format.number(rows.length), format.count(every.length, MATERIALS)),
        text: asks.text,
        drawn: rows.length > 0 && <Strip parts={[...FIRST.map((a) => ({ id: a, part: TO_DO[a].part, n: many([a]), label: TO_DO[a].label })), { id: "fine", part: "ready", n: every.length - rows.length, label: asks.fine }]} />,
      },
      now: {
        lit: ['.nx-list th:has([title^="Affected orders"])', ".nx-list"],
        title: top ? now.title(top.code, format.count(top.waiting!, ORDERS), format.number(same), same) : now.none,
        text: top ? now.text : now.noneText,
        drawn: top && <Rows rows={worst.map((r) => ({ id: keyOf(r), part: TO_DO[first(r)].part, n: r.waiting!, label: r.code, why: r.name }))} />,
      },
      means: {
        lit: ['.nx-list th:has([title^="What to do"])', ".nx-list"],
        title: buy + call ? means.title(call, buy, format.number) : means.none,
        text: buy ? `${means.text}${soon ? ` ${means.soon(format.date(soon))}` : ""}` : call ? means.calls : "",
        drawn: rows.length > 0 && <Rows rows={TURNS.map((t) => ({ id: t.id, part: t.part, n: many(t.of), ...means.turns[t.id] })).filter((t) => t.n)} />,
      },
      decide: decided(SAYS.next, LINKED.map((a) => ({ id: a, part: ACTIONS[a].part, n: under(a), says: decide[a](under(a)), why: ACTIONS[a].means, href: to.procurement({ view: "material", action: a, months }) }))),
    };
  },
});

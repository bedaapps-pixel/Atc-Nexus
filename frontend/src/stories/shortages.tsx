import { to } from "../addresses";
import { buying, type Action, type Buying } from "../api/buying";
import { keyOf, shortages, type ShortageRow, type Shortages, type ToDo } from "../api/materials";
import type { Part } from "../board";
import { Gap } from "../Models";
import { MATERIALS, ORDERS } from "../words";
import { ACTIONS, FIRST, inTurn, TO_DO } from "../words/actions";
import { SHORTAGES_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Rows, story, Strip, upTo } from "./kit";

const PART_OF: Record<ToDo, Part> = { data: "fix", verify: "confirm", purchase: "short", expedite: "covered", late: "late", hold: "none" };
/** Whose turn it is, by what weighs most of all that a material needs. */
const TURNS: { id: keyof typeof SAYS.means.turns; part: Part; of: ToDo[] }[] = [
  { id: "buy", part: "short", of: ["purchase"] },
  { id: "call", part: "late", of: ["expedite", "late"] },
  { id: "quality", part: "none", of: ["hold"] },
  { id: "files", part: "fix", of: ["data", "verify"] },
];
const LINKED: Action[] = ["purchase", "expedite", "late", "hold", "verify"];

export const ofShortages = story<[Shortages, Buying]>({
  sign: <Gap />,
  read: (of) => Promise.all([shortages(of.revision, upTo(of)), buying(of.revision, upTo(of))]),
  tell([{ rows: every }, { counts }], of) {
    const { format } = of;
    const { asks, now, means, decide } = SAYS;
    const months = upTo(of);
    const rows = every.filter((r) => r.actions.length);
    const first = (r: ShortageRow) => inTurn(r.actions)[0]!.kind;
    const many = (kinds: ToDo[]) => rows.filter((r) => kinds.includes(first(r))).length;
    const worst = rows.filter((r) => r.waiting).sort((a, b) => b.waiting! - a.waiting! || (a.first ?? "9").localeCompare(b.first ?? "9"));
    const [buy, call] = [many(["purchase"]), many(["expedite", "late"])];
    const soon = rows.filter((r) => first(r) === "purchase" && r.first).map((r) => r.first!).sort()[0];
    const [top] = worst;
    return {
      asks: {
        lit: [".hd-pagebar-views"],
        title: !every.length ? asks.nobody : asks.title(rows.length, format.number(rows.length), format.count(every.length, MATERIALS)),
        text: asks.text,
        drawn: rows.length > 0 && <Strip format={format} parts={[...FIRST.map((a) => ({ id: a, part: PART_OF[a], n: many([a]), label: TO_DO[a].label })), { id: "fine", part: "ready", n: every.length - rows.length, label: asks.fine }]} />,
      },
      now: {
        lit: ['.nx-list th:has([title^="Affected orders"])', ".nx-list"],
        title: top ? now.title(top.code, format.count(top.waiting!, ORDERS)) : now.none,
        text: top ? now.text : now.noneText,
        drawn: top && <Rows format={format} rows={worst.slice(0, 5).map((r) => ({ id: keyOf(r), part: PART_OF[first(r)], n: r.waiting!, label: r.code, why: r.name }))} />,
      },
      means: {
        lit: ['.nx-list th:has([title^="What to do"])', ".nx-list"],
        title: buy + call ? means.title(call, buy, format.number) : means.none,
        text: buy ? `${means.text}${soon ? ` ${means.soon(format.date(soon))}` : ""}` : call ? means.calls : "",
        drawn: rows.length > 0 && <Rows format={format} rows={TURNS.map((t) => ({ id: t.id, part: t.part, n: many(t.of), ...means.turns[t.id] })).filter((t) => t.n)} />,
      },
      decide: decided(of, SAYS.next, LINKED.map((a) => ({ id: a, part: PART_OF[a], n: counts[a].pairs, says: decide[a](counts[a].pairs), why: ACTIONS[a].means, href: to.procurement({ view: "material", action: a, months }) }))),
    };
  },
});

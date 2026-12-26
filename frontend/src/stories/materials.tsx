import { to } from "../addresses";
import { idleMaterials, keyOf, materialPeriods, materials, type ActionKind, type Figures, type IdleMaterials, type MaterialPeriods, type Materials } from "../api/materials";
import { viewOf } from "../pages/periods";
import { Reel } from "../Models";
import { CONDITION, GROUPS, MATERIALS } from "../words";
import { MATERIALS_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Columns, Rows, story, Strip, type Of } from "./kit";

/** Whether something of it is on its way in these months. Null: the files cannot say. */
const comes = (r: Figures) => (r.incoming.some((q) => q) ? true : r.incoming.includes(null) ? null : false);

/** The answer that the page has, however its months are cut. */
function list({ revision, get, plan, active }: Of): Promise<Materials | MaterialPeriods> {
  const { count, cut } = viewOf(get, plan, active);
  return cut ? materialPeriods(revision, count, cut) : materials(revision, count);
}

export const ofMaterials = story<[Materials | MaterialPeriods, IdleMaterials]>({
  sign: <Reel />,
  filters: (get) => (get("view") === "idle" ? ["q"] : ["q", "category", "do", "mark"]),
  read: (of) => Promise.all([list(of), idleMaterials("", of.revision)]),
  tell([{ rows: every, months: firsts }, idle], of) {
    const rows: Figures[] = every;
    const { format, months, active } = of;
    const { asks, now, means, decide } = SAYS;
    const short = rows.filter((r) => r.conditions.includes("short"));
    const each = firsts.map((m) => ({ m, n: short.filter((r) => r.shortFrom?.slice(0, 7) === m.slice(0, 7)).length }));
    const begins = each.find((x) => x.n);
    const [none, some, unknown] = [false, true, null].map((is) => short.filter((r) => comes(r) === is).length) as [number, number, number];
    const top = short.filter((r) => r.waiting).sort((a, b) => b.waiting! - a.waiting!)[0];
    const look = rows.filter((r) => r.actions.length || r.conditions.includes("check")).length;
    const check = rows.filter((r) => r.conditions.includes("check")).length;
    const later = !!firsts[0] && firsts[0].slice(0, 7) > active.cutoff.slice(0, 7);
    const has = (kind: ActionKind) => rows.filter((r) => r.actions.some((a) => a.kind === kind)).length;
    return {
      asks: {
        lit: [".nx-views"],
        title: short.length ? asks.title(format.number(short.length), format.count(rows.length, MATERIALS), short.length) : asks.none,
        text: asks.text,
        drawn: rows.length > 0 && <Rows rows={GROUPS.map((g) => ({ id: g.id, part: g.part, label: g.label, why: g.means, n: rows.filter((r) => r.conditions.some((c) => (g.of as string[]).includes(c))).length }))} />,
      },
      now: {
        lit: [".nx-list thead", ".nx-list"],
        title: begins ? now[later ? "later" : "title"](format.count(begins.n, MATERIALS), format.month(begins.m)) : now.none,
        text: begins ? now[later ? "laterText" : "text"] : now.noneText,
        drawn: begins && <Columns columns={each.map((x) => ({ id: x.m, label: format.monthShort(x.m), n: x.n, part: "short" }))} />,
      },
      means: {
        title: !short.length ? (look ? means.look(look, format.number(look)) : means.fine) : none ? means.title(none, format.number(none)) : means.all,
        text: short.length ? means.text : look ? means.lookText : means.fineText,
        drawn: short.length > 0 && <Strip parts={[{ id: "none", part: "short", n: none, label: means.none }, { id: "some", part: "late", n: some, label: means.some }, { id: "unknown", part: "fix", n: unknown, label: CONDITION.check.label }]} />,
      },
      decide: decided(SAYS.next, [
        { id: "buy", part: "short", n: has("buy"), ...decide.buy(has("buy")), href: to.materials({ months, do: "buy" }) },
        { id: "advance", part: "covered", n: has("advance"), ...decide.advance(has("advance")), href: to.materials({ months, do: "advance" }) },
        { id: "confirm", part: "late", n: has("confirm"), ...decide.confirm(has("confirm")), href: to.materials({ months, do: "confirm" }) },
        { id: "check", part: "fix", n: check, ...decide.check(check), href: to.toCheck(months) },
        { id: "hold", part: "none", n: has("hold"), ...decide.hold(has("hold")), href: to.materials({ months, do: "hold" }) },
        { id: "idle", part: "none", n: idle.total, ...decide.idle(idle.total), href: to.unasked() },
        top && { id: keyOf(top), part: "confirm", n: top.waiting!, ...decide.follow(top.code, top.waiting!), href: to.short(top, months) },
      ]),
    };
  },
});

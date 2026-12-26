import { ofKey, to } from "../addresses";
import { following, materialState, type Change, type Followed, type Following, type MaterialState, type What } from "../api/marks";
import type { OrderRow } from "../api/orders";
import { partIn, PARTS, type Part } from "../board";
import { Flagged } from "../Models";
import { MATERIALS, ORDERS } from "../words";
import { changeSaid, MARKS } from "../words/marks";
import { PART } from "../words/overview";
import { FOLLOWING_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { story, Strip } from "./kit";

const HELD: ReadonlySet<Part> = new Set(["short", "late", "confirm", "fix"]);
/** The worst first, and what is as before at the end. */
const TURNS: { what: What; part: Part }[] = [
  { what: "worse", part: "short" },
  { what: "gone", part: "fix" },
  { what: "other", part: "late" },
  { what: "new", part: "covered" },
  { what: "better", part: "ready" },
];
const BAD: ReadonlySet<MaterialState> = new Set(["check", "short"]);

export const ofFollowing = story<Following>({
  sign: <Flagged />,
  filters: ["q"],
  read: ({ revision }) => following(revision),
  tell({ orders, materials, than, why }, { format }) {
    const { asks, now, means, decide } = SAYS;
    const all = [...orders, ...materials];
    const became = (what: What) => all.filter((x) => x.change?.what === what).length;
    const other = all.filter((x) => x.change).length;
    const open = orders.flatMap(({ row }) => row ?? []);
    const parts = open.map(partIn);
    const held = parts.filter((p) => HELD.has(p)).length;
    const gone = all.filter((x) => !x.row).length;
    const first = <Row,>(rows: Followed<Row>[], what: What): (Followed<Row> & { change: Change }) | undefined => rows.find((x): x is Followed<Row> & { change: Change } => !!x.row && x.change?.what === what);
    const nameOf = (x: Followed<OrderRow>) => x.row?.sec || x.key;
    // Better or worse is said of the state alone. What to do about it goes by how the order stands now.
    const worse = first(orders.filter(({ row }) => row && HELD.has(partIn(row))), "worse");
    const better = first(orders.filter(({ row }) => row?.status === "ready"), "better");
    const runs = materials.filter(({ row }) => row && BAD.has(materialState(row)));
    const short = first(runs, "worse") ?? runs[0];
    const there = materials.filter(({ row }) => row).length;
    const meant = held ? { title: means.title(format.number(held), format.count(open.length, ORDERS)), text: means.text }
      : runs.length ? { title: means.materials(format.number(runs.length), runs.length, format.count(there, MATERIALS)), text: means.materialsText }
      : open.length || there ? { title: means.none, text: means.noneText }
      : all.length ? { title: means.gone, text: means.goneText }
      : { title: means.empty, text: means.emptyText };
    const against = !all.length ? { title: now.empty, text: now.emptyText }
      : !than ? { title: now.none, text: why === "pending" ? now.pending : why === "never" ? now.never : now.noneText }
      : { title: other ? now.title(format.number(other), other, format.number(became("worse")), became("worse")) : now.same, text: now.text(format.date(than.cutoff)) };
    return {
      asks: {
        lit: [".nx-views"],
        title: all.length ? asks.title(orders.length ? format.count(orders.length, ORDERS) : "", materials.length ? format.count(materials.length, MATERIALS) : "") : asks.none,
        text: all.length ? asks.text : asks.noneText,
        drawn: all.length > 0 && <Strip parts={[{ id: "order", part: "covered", n: orders.length, label: asks.parts.order }, { id: "material", part: "none", n: materials.length, label: asks.parts.material }]} />,
      },
      now: {
        lit: [".nx-list"],
        ...against,
        drawn: !!than && all.length > 0 && <Strip parts={[...TURNS.map(({ what, part }) => ({ id: what, part, n: became(what), label: MARKS.sign[what] })), { id: "same", part: "none" as const, n: all.length - other, label: now.as }]} />,
      },
      means: {
        ...meant,
        drawn: open.length > 0 && (held || !runs.length) && <Strip parts={PARTS.map((part) => ({ id: part, part, n: parts.filter((p) => p === part).length, label: PART[part].label }))} />,
      },
      decide: decided(SAYS.next, [
        !all.length && { id: "begin", part: "ready", n: 1, figure: "★", ...decide.begin, href: to.orders() },
        worse && { id: "worse", part: "short", n: 1, says: decide.worse(nameOf(worse)), why: changeSaid("order", worse.change, format), href: to.order(worse.key) },
        short && { id: "short", part: "late", n: 1, says: decide.short(ofKey(short.key).code), why: short.change ? changeSaid("material", short.change, format) : short.row!.name, href: to.material(ofKey(short.key)) },
        better && { id: "better", part: "ready", n: 1, says: decide.better(nameOf(better)), why: changeSaid("order", better.change, format), href: to.order(better.key) },
        gone > 0 && { id: "gone", part: "fix", n: gone, ...decide.gone(gone), href: to.following({ view: orders.some((x) => !x.row) ? undefined : "materials" }) },
      ]),
    };
  },
});

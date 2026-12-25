import { to } from "../addresses";
import { buying, type Action, type Buying } from "../api/buying";
import { nameOf, type Part } from "../board";
import { Lift } from "../Models";
import { DAYS, ORDERS } from "../words";
import { ACTIONS } from "../words/actions";
import { DELIVERIES } from "../words/buying";
import { BUYING_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Rows, story } from "./kit";

const PART_OF: Record<Action, Part> = { purchase: "short", expedite: "covered", late: "late", hold: "none", verify: "fix" };

export const ofBuying = story<Buying>({
  sign: <Lift />,
  read: ({ revision, months }) => buying(revision, months),
  tell({ calls, counts }, of) {
    const { months, format } = of;
    const { asks, now, means, decide } = SAYS;
    const late = calls.filter((c) => c.dates);
    const kinds = (Object.keys(PART_OF) as Action[]).filter((a) => counts[a].pairs);
    const [slow] = late;
    const waited = calls.filter((c) => c.orders).sort((a, b) => b.frees - a.frees || b.orders - a.orders);
    const [first] = waited;
    const still = late.reduce((sum, c) => sum + c.still, 0);
    const act = (a: Action) => to.procurement({ view: "material", action: a, months });
    return {
      asks: {
        lit: [".nx-actions-bar"],
        title: late.length ? asks.title(late.length, format.number(late.length)) : asks.none,
        text: asks.text,
        drawn: kinds.length > 0 && <Rows format={format} rows={kinds.map((a) => ({ id: a, part: PART_OF[a], n: counts[a].pairs, label: ACTIONS[a].label, why: ACTIONS[a].means }))} />,
      },
      now: {
        lit: [".nx-groups .nx-head", ".nx-list"],
        title: slow ? now.title(nameOf(slow), format.count(slow.dates, DELIVERIES)) : now.none,
        text: slow ? now.text : now.noneText,
        drawn: slow && <Rows format={format} rows={late.slice(0, 5).map((c) => ({ id: c.key, part: "late", n: c.dates, label: nameOf(c), why: c.oldest ? now.oldest(format.count(c.oldest, DAYS)) : undefined }))} />,
      },
      means: {
        lit: [".nx-groups .nx-head", ".nx-list"],
        title: !first ? means.none : first.frees ? means.title(nameOf(first), format.count(first.frees, ORDERS)) : means.most(nameOf(first), format.count(first.orders, ORDERS), first.orders),
        text: first ? means.text : means.noneText,
        drawn: first && <Rows format={format} rows={waited.slice(0, 5).map((c) => ({ id: c.key, n: c.orders, free: c.frees, label: nameOf(c), why: c.first ? means.first(format.date(c.first)) : undefined }))} />,
      },
      decide: decided(of, SAYS.next, [
        ...(first ? [{ id: "call", part: "confirm" as const, n: first.orders, ...decide.call(nameOf(first), first.orders), href: to.supplier(first.key, months) }] : []),
        { id: "still", part: "late", n: still, ...decide.still(still), href: to.procurement({ action: "late", months }) },
        { id: "buy", part: "short", n: counts.purchase.pairs, ...decide.buy(counts.purchase.pairs), href: act("purchase") },
        { id: "hold", part: "none", n: counts.hold.pairs, ...decide.hold(), href: act("hold") },
        { id: "verify", part: "fix", n: counts.verify.pairs, ...decide.verify(), href: act("verify") },
      ]),
    };
  },
});

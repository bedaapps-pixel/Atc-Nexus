import { to } from "../addresses";
import { buying, type Action, type Buying } from "../api/buying";
import { nameOf } from "../board";
import { Lift } from "../Models";
import { DAYS, ORDERS } from "../words";
import { ACTIONS } from "../words/actions";
import { DELIVERIES } from "../words/buying";
import { BUYING_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Rows, story } from "./kit";

export const ofBuying = story<Buying>({
  sign: <Lift />,
  filters: ["q", "action", "supplier", "material", "origin", "country"],
  read: ({ revision, months }) => buying(revision, months, Infinity),
  tell({ calls, counts }, of) {
    const { months, format } = of;
    const { asks, now, means, decide } = SAYS;
    const late = calls.filter((c) => c.dates);
    const kinds = (Object.keys(ACTIONS) as Action[]).filter((a) => counts[a].pairs);
    const slow = late.reduce((a, b) => (b.dates > (a?.dates ?? 0) ? b : a), late[0]);
    const same = late.filter((c) => c.dates === slow?.dates).length;
    const waited = calls.filter((c) => c.orders).sort((a, b) => b.frees - a.frees || b.orders - a.orders);
    const [first] = waited;
    const still = late.reduce((sum, c) => sum + c.still, 0);
    const act = (a: Action) => to.procurement({ view: "material", action: a, months });
    return {
      asks: {
        lit: [".nx-actions-bar"],
        title: late.length ? asks.title(late.length, format.number(late.length)) : asks.none,
        text: asks.text,
        drawn: kinds.length > 0 && <Rows rows={kinds.map((a) => ({ id: a, part: ACTIONS[a].part, n: counts[a].pairs, label: ACTIONS[a].label, why: ACTIONS[a].means }))} />,
      },
      now: {
        lit: [".nx-groups .nx-head", ".nx-list"],
        title: slow ? now.title(nameOf(slow), format.count(slow.dates, DELIVERIES), format.number(same), same) : now.none,
        text: slow ? now.text : now.noneText,
        drawn: slow && <Rows rows={late.map((c) => ({ id: c.key, part: "late", n: c.dates, label: nameOf(c), why: c.oldest ? now.oldest(format.count(c.oldest, DAYS)) : undefined }))} />,
      },
      means: {
        lit: [".nx-groups .nx-head", ".nx-list"],
        title: !first ? means.none : first.frees ? means.title(nameOf(first), format.count(first.frees, ORDERS)) : means.most(nameOf(first), format.count(first.orders, ORDERS), first.orders),
        text: first ? means.text : means.noneText,
        drawn: first && <Rows rows={waited.map((c) => ({ id: c.key, n: c.orders, free: c.frees, label: nameOf(c), why: c.first ? means.first(format.date(c.first)) : undefined }))} />,
      },
      decide: decided(SAYS.next, [
        first && { id: "call", part: "ready", n: first.orders, ...decide.call(nameOf(first), first.orders), href: to.supplier(first.key, months) },
        { id: "late", part: "late", n: late.length, ...decide.late(late.length, still, format.number(still)), href: to.procurement({ action: "late", months }) },
        { id: "buy", part: "short", n: counts.purchase.pairs, ...decide.buy(counts.purchase.pairs), href: act("purchase") },
        { id: "expedite", part: "covered", n: counts.expedite.pairs, ...decide.expedite(counts.expedite.pairs), href: act("expedite") },
        { id: "hold", part: "none", n: counts.hold.pairs, ...decide.hold(), href: act("hold") },
        { id: "verify", part: "confirm", n: counts.verify.pairs, ...decide.verify(), href: act("verify") },
      ]),
    };
  },
});

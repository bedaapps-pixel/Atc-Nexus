/** The ring while it is open, or its list: what it is about is read here, and all of it goes when it is shut. */
import { useHadi } from "hadi-ui";
import { useEffect } from "react";
import type { Thing } from "../addresses";
import { buyingRead } from "../api/buying";
import type { ApiError } from "../api/call";
import { orderRow } from "../api/orders";
import { useAnswer } from "../hooks";
import type { Months } from "../range";
import { OFF, RING } from "../words/ring";
import { ActionRing, type Point, type RingAbout, type RingItem } from "./ActionRing";
import { AsList } from "./AsList";
import { piecesOf, piecesOfPage, type AroundPage, type Doing, type Facts } from "./pieces";
import type { Found } from "./things";

export interface Opened extends Found {
  at: Point;
  held: boolean;
  keys: boolean;
  /** An ordinary list in place of the ring. */
  list: boolean;
  /** What had the focus. */
  from: Element | null;
}
interface Props {
  of: Opened;
  /** What the page is called, and what stands in its ring. */
  title: string;
  page: AroundPage;
  doing: Doing;
  revision: number;
  /** The period the person looks at, and whether a plan opens with it: then no address says it. */
  months: Months;
  usual: boolean;
  onStop: (e: ApiError) => void;
  onClose: () => void;
}
/** What an order waits for; of a material and a supplier only what this window knows already. */
const factsOf = async ({ kind, key }: Thing, revision: number, months: Months): Promise<Omit<Facts, "waits">> =>
  kind === "order" ? { order: await orderRow(key, revision, months) } : { buying: await buyingRead(revision, months) };

export function OpenRing({ of: { of, row, list, ...how }, title, page, doing, revision, months, usual, onStop, onClose }: Props) {
  const { format } = useHadi();
  const thing = of.kind === "page" ? null : of;
  const { data, error, busy } = useAnswer(thing && "ring", () => factsOf(thing!, revision, months), onStop);
  const facts: Facts = { waits: data ? "" : error && !busy ? OFF.unread : OFF.reading, ...data };
  useEffect(() => {
    row?.setAttribute("data-ring", "");
    return () => row?.removeAttribute("data-ring");
  }, [row]);
  const general = piecesOfPage(page);
  const [about, items]: [RingAbout, RingItem[]] = thing ? piecesOf(thing, { ...doing, months: usual ? undefined : months, format, facts, page: general }) : [{ kind: RING.kind.page, name: title }, general];
  return list ? <AsList at={how.at} from={how.from} about={about} items={items} onClose={onClose} /> : <ActionRing {...how} about={about} items={items} onClose={onClose} />;
}

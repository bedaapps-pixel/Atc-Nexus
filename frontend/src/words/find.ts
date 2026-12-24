/** The words of what Ctrl and K finds beyond the materials (T066; p17, p18). */
import type { Named, Source } from "../api/find";
import { quantity } from "../quantity";

export const FIND = {
  orders: "Orders",
  materials: "Materials",
  idle: "In stock, not requested",
  /** After the name of a material. */
  excluded: ", excluded",
  suppliers: "Suppliers",
  purchaseOrders: "Purchase orders",
  salesLines: "Sales lines",
  secs: "SEC items",
  /** Over a kind of which more fit than are shown. */
  some: (label: string, shown: number, total: string) => `${label}, ${shown} of ${total}`,
  nothing: "What can be searched for",
  nothingSays: (text: string) => `Nothing has “${text}” in it. Type a part of an order, SEC item, sales line, purchase order or supplier, or of the code or name of a material.`,
  failed: (why: string) => `Orders, suppliers and stock could not be searched. ${why}`,
  materialsFailed: (why: string) => `The materials could not be searched. ${why}`,
};
const orders = (n: number) => (n === 1 ? "1 order" : `${n} orders`);
/** How many orders bear the name, and what its link does not show. */
export const NAMED = (r: Named) =>
  [r.orders && orders(r.orders), r.later && `${orders(r.later)}${r.orders ? " more" : ""} after twelve months`].filter(Boolean).join(", ");
export const IDLE_ROW = (r: { uom: string; onHand: number | null; held: number | null; excluded: boolean }) => `${quantity(r.onHand)} ${r.uom} in stock, ${quantity(r.held)} on hold, no open order asks for it${r.excluded ? FIND.excluded : ""}`;
/** Of whom nothing is asked: what they bring, since that is what opens. */
export const BRINGS = (r: Source) =>
  r.material ? `brings ${r.material.code}${r.materials > 1 ? ` and ${r.materials - 1} more` : ""}` : "nothing to ask, and no order needs what it brings";

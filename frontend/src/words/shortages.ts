/** The words of Shortage Analysis. */
import { NONE } from "../words";

/** What a product group or a SEC item changes, after “Plant-wide quantities.”: the rows, and no quantity (p18). */
export const plantWide = (group: string, sec: string) => {
  const orders = [group && (group === NONE ? "without a product group" : `of product group ${group}`), sec && (sec === NONE ? "without a SEC item" : `with SEC item ${sec}`)].filter(Boolean).join(group === NONE && sec === NONE ? " and " : " ");
  return `The rows are what orders ${orders} ask for. Each quantity is that of all orders of the plant.`;
};
export const SHORTAGE = "“Shortage” adds up what the orders of each month miss at its end. Every quantity is plant-wide.";
export const NO_DAY = "Of it on late deliveries without a new date. Counted once, in the first month";

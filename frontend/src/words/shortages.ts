/** The words of Shortage Analysis. */
import { either, partsOf } from "../several";
import { NONE } from "../words";

/** What a product group or a SEC item changes, after “Plant-wide quantities.”: the rows, and no quantity (p18). */
export const plantWide = (group: string, sec: string) => {
  const says = (chosen: string, has: string, without: string) => {
    const [parts, named] = [partsOf(chosen), partsOf(chosen).filter((x) => x !== NONE)];
    return [named.length && `${has} ${either(named)}`, parts.length > named.length && without].filter(Boolean).join(" or ");
  };
  const orders = [says(group, "of product group", "without a product group"), says(sec, "with SEC item", "without a SEC item")].filter(Boolean).join(group === NONE && sec === NONE ? " and " : " ");
  return `The rows are what orders ${orders} ask for. Each quantity is that of all orders of the plant.`;
};
export const SHORTAGE = "“Shortage” adds up what the orders of each month miss at its end. Every quantity is plant-wide.";
export const NO_DAY = "Of it on late deliveries without a new date. Counted once, in the first month";

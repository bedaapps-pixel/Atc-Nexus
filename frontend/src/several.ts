/** Several choices in one filter. In an address, a kept view and a request they are one text, so one choice alone is written as it always was. */

/** No cell of a file can hold it, so it stands in no name. The server has the same (`BETWEEN` in backend/planning/web.py). */
const BETWEEN = "\u001f";
/** Letters of a whole address, as it is sent: a server refuses one line of 4,094. */
export const ROOM = 3600;

export const partsOf = (chosen: string): string[] => chosen.split(BETWEEN).filter(Boolean);
export const joined = (parts: string[]): string => parts.join(BETWEEN);
/** Only what `of` has: an address can say anything. */
export const known = (chosen: string, of: object): string => joined(partsOf(chosen).filter((x) => Object.hasOwn(of, x)));
/** Whether a filter lets this one through: it is one of the chosen, or nothing is chosen. */
export function among(chosen: string): (value: string) => boolean {
  const parts = new Set(partsOf(chosen));
  return (value) => !parts.size || parts.has(value);
}
/** How many letters it takes in the address. */
export const lengthOf = (value: string) => encodeURIComponent(BETWEEN + value).length;
/** “LV”, “LV or MV”, “LV, MV or HV” */
export const either = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`);

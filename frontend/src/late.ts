/** A scroll that is told of late (calm.ts). The mark stands on the event itself, so that every copy of this file knows it. */
const LATE = "nxLate";
export const tellsLate = () => Object.assign(new Event("scroll"), { [LATE]: true });
/** Nothing moved just now: the table was only told of it late. */
export const isLate = (e: Event) => LATE in e;

/** When somebody last pressed, typed, turned the wheel or moved a finger, on any page: what comes by itself waits until nobody is at work (ahead.ts, newest.ts). */
let last = Date.now();
/** A moment that is still to come is none: the clock of the computer was put back. */
export const touchedAt = () => (last > Date.now() ? 0 : last);

const HANDS = ["pointerdown", "keydown", "wheel", "touchmove"];
for (const hand of HANDS) window.addEventListener(hand, () => { last = Date.now(); }, { capture: true, passive: true });

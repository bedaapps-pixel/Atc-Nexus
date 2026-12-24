import type { AppLook } from "hadi-ui";

/**
 * The style of Nexus, in this one place. Green is the company's colour and the colour of what can be pressed.
 * Red: runs short. Amber: hangs on something that is not certain. Violet: the data has to be checked. Green: enough.
 * The letters are those of the computer it is read on (Segoe UI on Windows), as page 18 of the book asks.
 */
export const look: AppLook = {
  font: { latin: "system-ui" },
  shape: { "radius-control": "8px", "radius-block": "12px", gutter: "16px" },
};

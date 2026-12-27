/**
 * The library's window with a form in it, for every one that asks “discard?” (`dirty`). Up to hadi-ui 0.18.1 the answer
 * “Keep editing” stands where the form's own buttons come back: the second press of a double one closed the form with what
 * was written in it, or sent it half written (A174). This file goes when hadi-ui 0.19.0 or newer is taken; `key` for each
 * record, where one form follows another, stays.
 */
import { Dialog as Window } from "hadi-ui";
import { Fragment, useRef, type ComponentProps, type MouseEvent } from "react";

/** Two presses this close are a double one. Where the computer itself counts them as one, as somebody set it for a slow hand, it may take longer. */
const TWICE = 500, SLOWLY = 1000;

export function Dialog({ actions, ...rest }: ComponentProps<typeof Window>) {
  const answered = useRef(-Infinity);
  const once = (e: MouseEvent) => {
    const row = (e.target as Element).closest("button")?.closest(".hd-actions");
    if (!row || !e.detail) return; // a key has no `detail`
    // The row that asks is the one that says so aloud. Two quick presses on the form's own buttons are both meant.
    if (row.querySelector(":scope > [role=alert]")) answered.current = e.timeStamp;
    else if (e.timeStamp - answered.current < (e.detail > 1 ? SLOWLY : TWICE)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  return (
    // The window is drawn elsewhere in the page, but its presses come through here.
    <div style={{ display: "contents" }} onClickCapture={once}>
      {/* With a key they are buttons of their own: else “Keep editing” becomes the one that sends, with the place of the keys still on it, and a second Enter presses it. */}
      <Window {...rest} actions={actions && <Fragment key="own">{actions}</Fragment>} />
    </div>
  );
}

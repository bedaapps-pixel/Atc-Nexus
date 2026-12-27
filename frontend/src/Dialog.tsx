/**
 * The library's window with a form in it, for every one that asks “discard?” (`dirty`). Up to hadi-ui 0.18.1 the answer
 * “Keep editing” stands where the form's own buttons come back: the second press of a double one closed the form with what
 * was written in it, or sent it half written (A174). This file goes when hadi-ui 0.19.0 or newer is taken; `key` for each
 * record, where one form follows another, stays.
 */
import { Dialog as Window } from "hadi-ui";
import { Fragment, useRef, type ComponentProps, type MouseEvent } from "react";

/** As long as a computer waits for the second press of a double one. */
const TWICE = 500;

export function Dialog({ actions, ...rest }: ComponentProps<typeof Window>) {
  const last = useRef(-Infinity);
  const once = (e: MouseEvent) => {
    if (!e.detail) return; // a key, which a double press of the hand is not
    const button = (e.target as Element).closest("button");
    if (button && e.timeStamp - last.current < TWICE) {
      e.preventDefault();
      e.stopPropagation();
    }
    // Only from the buttons under the form: what is pressed in it may be pressed fast.
    if (button?.closest(".hd-actions")) last.current = e.timeStamp;
  };
  return (
    // The window is drawn elsewhere in the page, but its presses come through here.
    <div style={{ display: "contents" }} onClickCapture={once}>
      {/* With a key they are buttons of their own: else “Keep editing” becomes the one that sends, with the place of the keys still on it, and a second Enter presses it. */}
      <Window {...rest} actions={actions && <Fragment key="own">{actions}</Fragment>} />
    </div>
  );
}

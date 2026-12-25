/** How large the letters are and how much room stands around them, in the menu of the account. */
import type { Size } from "../own";

export const SIZE = {
  title: "Text and spacing",
  text: "Text size",
  room: "Spacing",
  means: "The page changes at once. It is kept at your account, for you alone, and holds on every computer.",
  usual: "As at first",
  done: "Done",
};
export const TEXTS: { value: Size["text"]; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "large", label: "Large" },
  { value: "larger", label: "Larger" },
];
export const ROOMS: { value: Size["room"]; label: string }[] = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
];

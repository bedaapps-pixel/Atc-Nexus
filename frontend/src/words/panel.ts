/** What the side panel of every page says about itself. */
export const SIDE = {
  width: "Width of the panel",
  assistant: "Width of the assistant",
  widthHow: "Pull to make the panel wider or narrower. Press twice for its usual width.",
  previous: "Previous in the list",
  next: "Next in the list",
  place: (at: string, of: string) => `${at} of ${of}`,
  asks: "Leave this without saving?",
  loses: "What you typed or changed here is not saved, and goes when the next one opens.",
  leave: "Leave it",
};

/** For the columns of a table that Nexus draws itself. In the words that the other tables have from the library. */
export const COLUMNS_OF = {
  title: "Columns",
  earlier: (column: string) => `Move to the start: ${column}`,
  later: (column: string) => `Move to the end: ${column}`,
  reset: "Reset the table",
  width: (column: string) => `Width of ${column}`,
};

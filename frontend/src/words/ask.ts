/** The words of the assistant that every page needs. What stands in its panel and on its pages comes with them (words/ai.ts). */
export const AI = {
  name: "Ask AI",
  open: "Ask AI (Ctrl and I)",
  first: "Ask about orders, materials and suppliers, in Arabic or English. It reads the plan in use, makes charts, Excel, PDF and PowerPoint, and changes nothing without your press.",
  files: (cutoff: string) => `Files of ${cutoff}`,
  older: (cutoff: string) => `Files of ${cutoff}, no longer the plan in use`,
  notKnown: "not known",
};

/** The words of the morning: what changed, what is worst, whom to start with. */
export const MORNING = {
  name: "This morning",
  fold: "Fold the summary",
  unfold: "Show the summary",
  /** Beside the folded line, once the plan is another one than when it was folded. */
  news: "There is a new plan since you folded this",
  more: "Ask more",
  changed: "Changed",
  /** In place of it, without a plan before. */
  now: "Now",
  worst: "Worst",
  start: "Start with",
  ready: (n: number, count: string) => (n ? `${count} ${n === 1 ? "is" : "are"} ready` : "No order is ready"),
  /** `more`: against the plan before. */
  than: (more: number, count: string, day: string) => (more ? `, ${count} ${more > 0 ? "more" : "fewer"} than in the files of ${day}. ` : `, as many as in the files of ${day}. `),
  newlyShort: (n: number, count: string) => (n ? `${count} newly ${n === 1 ? "runs" : "run"} short.` : "No material newly runs short."),
  short: (n: number, count: string) => (n ? `${count} ${n === 1 ? "runs" : "run"} short.` : "No material runs short."),
  holds: (orders: string) => ` holds ${orders}`,
  late: (days: string) => `, its oldest delivery ${days} late`,
  nothing: "No material holds an order.",
  buy: (code: string) => `the purchase of ${code}`,
  frees: (orders: string, buy: boolean) => `: ${buy ? "it" : "their answer"} alone frees ${orders}.`,
  waits: (n: number, orders: string, buy: boolean) => `: ${orders} ${n === 1 ? "waits" : "wait"} for ${buy ? "it" : "them"}, and for something else as well.`,
  nobody: "No order waits for an answer.",
};

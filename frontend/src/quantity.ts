/** Up to two decimals, and never a shortage hidden by the rounding (C46, A53). A quantity nobody knows is a dash. */
const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function quantity(q: number | null | undefined): string {
  if (q == null) return "—";
  if (q !== 0 && Math.abs(q) < 0.005) return q < 0 ? "> −0.01" : "< 0.01";
  return nf.format(q).replace("-", "−");
}

/** In a list a quantity of four figures or more goes without its decimals, so that it is never cut. The exact one is in the details. */
export const inList = (q: number | null | undefined): string => quantity(q != null && Math.abs(q) >= 1_000 ? Math.sign(q) * Math.round(Math.abs(q)) : q); // a half goes away from zero on both sides

/** To the last digit, where a figure is a limit that is typed against: “At most 0.12” would be wrong of 0.117. */
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 20 });
export const exactly = (q: number): string => whole.format(q).replace("-", "−");

/** All of them together. One that nobody knows leaves the whole unknown. The last digits are what a computer leaves of 0.1 + 0.2, and go. */
export const sumOf = (all: (number | null)[]): number | null => (all.includes(null) ? null : Math.round(all.reduce<number>((a, b) => a + b!, 0) * 1e6) / 1e6 || 0);

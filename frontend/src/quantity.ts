/** Up to two decimals, and never a shortage hidden by the rounding (C46, A53). A quantity nobody knows is a dash. */
const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function quantity(q: number | null | undefined): string {
  if (q == null) return "—";
  if (q !== 0 && Math.abs(q) < 0.005) return q < 0 ? "> −0.01" : "< 0.01";
  return nf.format(q).replace("-", "−");
}

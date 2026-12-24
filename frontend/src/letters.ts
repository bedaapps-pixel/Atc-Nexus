/**
 * The room the longest figure of a list needs, in the letters of this computer: each has its own, and a figure that is cut
 * reads as another one. Seven digits and a sign, as the largest quantities of a plant have.
 */
export function figureWidth(): number {
  const of = document.createElement("span");
  of.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums";
  of.textContent = "−8,888,888";
  (document.querySelector(".hd-root") ?? document.body).append(of);
  const wide = Math.ceil(of.getBoundingClientRect().width);
  of.remove();
  return wide || 66; // no page is drawn, as in the tests: what Windows needs
}

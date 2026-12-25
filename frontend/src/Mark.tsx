import { useId } from "react";

/** From the lower ring to the upper one: what comes from the stores and the suppliers, on its way to the orders. */
const WAY = "M6 22.77V8.3A3.6 3.6 0 0 1 13.01 7.15L18.99 24.85A3.6 3.6 0 0 0 26 23.7V9.23";

interface Props {
  size?: number;
  /** `draws`: the way is drawn once. `runs`: a light goes along it for as long as something is awaited. Left out: it stands still. */
  moves?: "draws" | "runs";
}
/** The mark of Nexus. Its colours and movements stand in app.css; public/mark.svg is the same one for the tab and the phone. */
export function Mark({ size = 32, moves }: Props) {
  const paint = useId();
  return (
    <svg className="nx-mark" data-moves={moves} role="img" aria-label="Nexus" width={size} height={size} viewBox="0 0 32 32" fill="none">
      <linearGradient id={paint} gradientUnits="userSpaceOnUse" x1="6" y1="26" x2="26" y2="6">
        <stop className="nx-mark-from" />
        <stop className="nx-mark-over" offset=".5" />
        <stop className="nx-mark-to" offset="1" />
      </linearGradient>
      <path className="nx-mark-way" d={WAY} pathLength={1} stroke={`url(#${paint})`} strokeWidth="5" />
      <path className="nx-mark-light" d={WAY} pathLength={1} strokeWidth="1.8" strokeLinecap="round" />
      <circle className="nx-mark-from" cx="6" cy="25.7" r="2.92" strokeWidth="2.35" />
      <circle className="nx-mark-to" cx="26" cy="6.3" r="2.92" strokeWidth="2.35" />
    </svg>
  );
}

/** While Nexus asks who is there. */
export const Opens = () => (
  <div className="nx-opens" role="status">
    <span className="hd-sr">Nexus opens</span>
    <Mark size={72} moves="runs" />
  </div>
);

import type { CSSProperties } from "react";

/** The box that an order builds, taken apart: its band and two sides are an N. Where a part goes when it leaves the box: across and down. */
const PARTS: { of: "low" | "high" | "band" | "rest"; d: string; to: [number, number] }[] = [
  { of: "rest", d: "M5.5 8L16 2L19.6 4.1L19.6 16.2Z", to: [0, -1] },
  { of: "rest", d: "M12.4 23.4L19.9 27.8L16 30L12.4 27.9Z", to: [0, 1] },
  { of: "low", d: "M3.9 18.7L10.5 22.5L10.5 26.8L3.9 23Z", to: [-0.9, 0.5] },
  { of: "high", d: "M21.5 5.2L28.1 9L28.1 20.9L21.5 17.1Z", to: [0.9, -0.5] },
  { of: "band", d: "M3.9 9L28.1 23L21.5 26.8L3.9 16.6Z", to: [0, 0] },
];
interface Props {
  size?: number;
  /** `lives`: calm, all the time, and stronger under the pointer. `works`: strong, while something is awaited. `still`: on paper. */
  moves?: "lives" | "works" | "still";
}
/** The mark of Nexus. Its colours and movements stand in mark.css; public/mark.svg is the same one for the tab and the phone. */
export const Mark = ({ size = 32, moves = "lives" }: Props) => (
  <svg className="nx-mark" data-moves={moves} role="img" aria-label="Nexus" width={size} height={size} viewBox="0 0 32 32">
    {PARTS.map(({ of, d, to: [x, y] }, n) => (
      <path key={d} data-of={of} d={d} style={{ "--n": n, "--x": x, "--y": y } as CSSProperties} />
    ))}
  </svg>
);

/** While Nexus asks who is there. */
export const Opens = () => (
  <div className="nx-opens" role="status">
    <span className="hd-sr">Nexus opens</span>
    <Mark size={96} moves="works" />
  </div>
);
/** The same over the first second of the program, while its page is read: what lies under it can be used already. */
export const Curtain = () => (
  <div className="nx-opens nx-curtain" aria-hidden>
    <Mark size={96} moves="works" />
  </div>
);

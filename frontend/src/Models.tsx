import { Fragment, type ReactNode } from "react";

/**
 * The signs of the menu: small models of what stands in a transformer factory, seen from the same corner and in the same light as the
 * box of the mark (Mark.tsx). Each is put together from boxes and drums. Their colours stand in
 * menu.css: green as the tank, copper, steel. They never move and say no state.
 */
type Stuff = "tank" | "copper" | "steel";
type Point = [x: number, y: number, z: number];

const n = (v: number) => Math.round(v * 100) / 100;
/** From the room to the sheet: x runs to the right and down, y to the left and down, z up. */
const at = ([x, y, z]: Point): [number, number] => [n(16 + (x - y) * 0.866), n(16 + (x + y) * 0.5 - z)];
const line = (points: Point[], close = true) => `M${points.map((p) => at(p).join(" ")).join("L")}${close ? "Z" : ""}`;
const face = (stuff: Stuff, side: "top" | "left" | "right", points: Point[]) => <path d={line(points)} fill={`var(--${stuff}-${side})`} />;

/** A box from one corner to the other. Three sides of it are seen. */
const Box = ({ of, from: [x, y, z], to: [X, Y, Z] }: { of: Stuff; from: Point; to: Point }) => (
  <>
    {face(of, "left", [[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]])}
    {face(of, "right", [[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]])}
    {face(of, "top", [[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]])}
  </>
);
/** A drum that stands: the middle of its foot, how wide and how high. */
const Drum = ({ of, foot: [x, y, z], r, high }: { of: Stuff; foot: Point; r: number; high: number }) => {
  const [cx, low] = at([x, y, z]), top = low - high, rx = n(r * 1.2247), ry = n(r * 0.7071);
  const side = (from: number, to: number, shade: string) => {
    const dip = (v: number) => n(ry * Math.sqrt(Math.max(0, 1 - ((v - cx) / rx) ** 2)));
    return <path d={`M${n(from)} ${n(top + dip(from))}A${rx} ${ry} 0 0 0 ${n(to)} ${n(top + dip(to))}V${n(low + dip(to))}A${rx} ${ry} 0 0 1 ${n(from)} ${n(low + dip(from))}Z`} fill={`var(--${of}-${shade})`} />;
  };
  return (
    <>
      {side(cx - rx, cx + rx * 0.2, "left")}
      {side(cx + rx * 0.15, cx + rx, "right")}
      <ellipse cx={cx} cy={n(top)} rx={rx} ry={ry} fill={`var(--${of}-top)`} />
    </>
  );
};
/** The turns of wire on a drum, so high over its foot. */
const Turns = ({ foot: [x, y, z], r, at: highs }: { foot: Point; r: number; at: number[] }) => {
  const [cx, low] = at([x, y, z]), rx = n(r * 1.2247 - 0.4), ry = n(r * 0.7071);
  return <path d={highs.map((h) => `M${n(cx - rx)} ${n(low - h)}A${rx} ${ry} 0 0 0 ${n(cx + rx)} ${n(low - h)}`).join("")} fill="none" stroke="var(--copper-right)" strokeWidth={0.8} />;
};
const Line = ({ through, of, wide = 1.4 }: { through: Point[]; of: string; wide?: number }) => <path d={line(through, false)} fill="none" stroke={`var(--${of})`} strokeWidth={wide} strokeLinecap="round" strokeLinejoin="round" />;

/** One sign. `down` brings its middle to the middle of the sheet. */
const Model = ({ children, down = 0 }: { children: ReactNode; down?: number }) => (
  <svg className="nx-model" viewBox="0 0 32 32" aria-hidden>
    <g transform={`translate(0 ${down})`}>{children}</g>
  </svg>
);

/** Overview: the transformer itself, its tank with fins and three bushings. */
export const Transformer = () => (
  <Model down={2.5}>
    <Box of="tank" from={[-7, -5, -7]} to={[7, 5, 5]} />
    {[-3, 0, 3].map((y) => <Line key={y} of="tank-top" wide={1.1} through={[[7, y, -4.6], [7, y, 2.4]]} />)}
    {[-4.4, 0, 4.4].map((x) => <Drum key={x} of="steel" foot={[x, 0, 5]} r={1.5} high={5.4} />)}
  </Model>
);
/** Material Explorer: copper wire on its reel. */
export const Reel = () => (
  <Model down={-0.5}>
    <Drum of="steel" foot={[0, 0, -8]} r={10} high={2} />
    <Drum of="copper" foot={[0, 0, -6]} r={7.4} high={10} />
    <Turns foot={[0, 0, -6]} r={7.4} at={[2, 4, 6]} />
    <Drum of="steel" foot={[0, 0, 4]} r={10} high={2} />
    <ellipse cx={16} cy={10} rx={2.9} ry={1.7} fill="var(--hole)" />
  </Model>
);
/** Material Plan: what is left of a material, month after month, and the delivery that fills it again. */
export const Months = () => (
  <Model down={2}>
    {[[14, "tank"], [9.5, "tank"], [5, "tank"], [12, "copper"]].map(([high, of], i) => (
      <Box key={i} of={of as Stuff} from={[-11.5 + i * 6, -3, -5]} to={[-7 + i * 6, 3, -5 + (high as number)]} />
    ))}
  </Model>
);
/** MO Readiness: the part inside, a core with its three coils, as it is put together. */
export const Core = () => (
  <Model down={1}>
    <Box of="steel" from={[-11.5, -2.4, -8.5]} to={[11.5, 2.4, -6]} />
    {[-7.6, 0, 7.6].map((x) => (
      <Fragment key={x}>
        <Drum of="copper" foot={[x, 0, -6]} r={3.7} high={11} />
        <Turns foot={[x, 0, -6]} r={3.7} at={[2.8, 5.6, 8.4]} />
        <Box of="steel" from={[x - 1.7, -1.7, 5]} to={[x + 1.7, 1.7, 7]} />
      </Fragment>
    ))}
    <Box of="steel" from={[-11.5, -2.4, 6.4]} to={[11.5, 2.4, 9]} />
  </Model>
);
/** Shortage Analysis: four crates, and one of them is not there. */
export const Gap = () => (
  <Model down={3}>
    <Box of="tank" from={[-9, -9, -4]} to={[-0.6, -0.6, 4.4]} />
    <Box of="tank" from={[0.6, -9, -4]} to={[9, -0.6, 4.4]} />
    <Box of="tank" from={[-9, 0.6, -4]} to={[-0.6, 9, 4.4]} />
    <path className="nx-model-none" d={line([[0.9, 0.9, -4], [8.8, 0.9, -4], [8.8, 8.8, -4], [0.9, 8.8, -4]])} />
  </Model>
);
/** Procurement: a crate comes in on the hook of the crane. */
export const Lift = () => (
  <Model down={5}>
    <Box of="tank" from={[-7, -7, -7]} to={[7, 7, 3]} />
    <Line of="copper-left" wide={2} through={[[0, 7, -7], [0, 7, 3], [0, -7, 3]]} />
    <Line of="rope" through={[[-7, 7, 3], [0, 0, 15], [7, -7, 3]]} />
    <Line of="rope" through={[[7, 7, 3], [0, 0, 15]]} />
    <Line of="rope" wide={2.4} through={[[0, 0, 15], [0, 0, 19]]} />
  </Model>
);
/** Reports: the plate that says what a transformer is, with its lines. */
export const Plate = () => (
  <Model>
    <Box of="steel" from={[-9.5, -1.6, -9]} to={[9.5, 1.2, 9]} />
    <path d={line([[-7.6, 1.2, -7.2], [7.6, 1.2, -7.2], [7.6, 1.2, 7.2], [-7.6, 1.2, 7.2]])} fill="var(--white)" />
    <Line of="hole" wide={1.7} through={[[-5, 1.2, 4.6], [3, 1.2, 4.6]]} />
    {[[-4.6, 4], [0, 7], [4.6, 5]].map(([x, high]) => <Line key={x} of={x ? "tank-left" : "copper-left"} wide={2.8} through={[[x!, 1.2, -4.8], [x!, 1.2, -4.8 + high!]]} />)}
  </Model>
);
/** Tasks: a job card with its tick. */
export const Card = () => (
  <Model down={0.5}>
    <Box of="tank" from={[-10, -10, -3]} to={[10, 10, 0]} />
    <Line of="white" wide={2.8} through={[[-4.5, 2.5, 0], [0.5, 5, 0], [3.5, -6, 0]]} />
  </Model>
);
/** Following: the crate with a flag on it, so that it is found among the others. */
export const Flagged = () => (
  <Model down={6}>
    <Box of="tank" from={[-7.5, -7.5, -7]} to={[7.5, 7.5, 1]} />
    <Line of="steel-left" wide={1.6} through={[[0, 0, 1], [0, 0, 18]]} />
    <path d={line([[0, 0, 18], [9, 0, 18], [6.4, 0, 14.6], [9, 0, 11.2], [0, 0, 11.2]])} fill="var(--copper-left)" />
  </Model>
);
/** Data: the four files of Odoo, one on the other. */
export const Files = () => (
  <Model down={1}>
    {(["steel", "tank", "steel", "tank"] as const).map((of, i) => <Box key={i} of={of} from={[-9.5, -9.5, -8 + i * 4.2]} to={[9.5, 9.5, -5.8 + i * 4.2]} />)}
  </Model>
);
/** Settings: the tap changer, turned to one of its positions. */
export const Dial = () => (
  <Model down={1}>
    <Drum of="steel" foot={[0, 0, -4.5]} r={11.4} high={4.5} />
    {[0, 1, 2, 3, 4, 5].map((i) => {
      const [cx, cy] = at([Math.cos((i * Math.PI) / 3) * 8.6, Math.sin((i * Math.PI) / 3) * 8.6, 0]);
      return <circle key={i} cx={cx} cy={cy} r={1} fill="var(--hole)" />;
    })}
    <Drum of="tank" foot={[0, 0, 0]} r={5.2} high={6} />
    <Line of="white" wide={2} through={[[-1.5, 0.5, 6], [3.8, -1.2, 6]]} />
  </Model>
);

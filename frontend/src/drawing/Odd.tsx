import { Badge, Button, Section } from "hadi-ui";
import { useState, type ReactNode } from "react";

const ROWS: { id: string; file: string; where: string; what: ReactNode; was: string; now: string; by: string; orders: number }[] = [
  { id: "a", file: "Stock on hand", where: "row 53", what: <><b>CF-0800</b> copper foil: ten times the stock</>, was: "2,140 KG", now: "21,400 KG", by: "A digit too many?", orders: 39 },
  { id: "b", file: "Incoming transfers", where: "row 63", what: <><b>PB-0030</b> pressboard: the delivery moved by a year</>, was: "28 Jan 2027", now: "28 Jan 2028", by: "The wrong year?", orders: 3 },
  { id: "c", file: "Manufacturing orders", where: "whole file", what: <>Far more orders left the file than usual</>, was: "3 to 9 a time", now: "38 left", by: "Exported with a filter on?", orders: 38 },
  { id: "d", file: "Stock on hand", where: "row 59", what: <><b>TC-0007</b> tap changer: no stock at all any more</>, was: "46 PC", now: "0 PC", by: "Used up, or a location left out?", orders: 44 },
];
export function Odd() {
  const [ok, setOk] = useState<string[]>(["d"]);
  const left = ROWS.length - ok.length;
  return (
    <Section title={`${left} things look odd against the plan in use`} note="Look at them before you publish. Nothing here stops you.">
      <table className="hd-table od">
        <thead><tr><th style={{ width: "27%" }}>What looks odd</th><th data-kind="number">In use now</th><th data-kind="number">New files</th><th>Perhaps</th><th>Where</th><th data-kind="number">Orders on it</th><th /></tr></thead>
        <tbody>{ROWS.map((r) => (
          <tr key={r.id} data-ok={ok.includes(r.id) || undefined}>
            <td>{r.what}</td><td data-kind="number">{r.was}</td><td data-kind="number"><b>{r.now}</b></td><td>{r.by}</td><td>{r.file}<small>{r.where}</small></td><td data-kind="number">{r.orders}</td>
            <td>{ok.includes(r.id) ? <Badge tone="success">Right, says Ann Planner</Badge> : <span className="hd-row"><Button onClick={() => setOk([...ok, r.id])}>It is right</Button><Button variant="quiet">Ask why</Button></span>}</td>
          </tr>
        ))}</tbody>
      </table>
    </Section>
  );
}

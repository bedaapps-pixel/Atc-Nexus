import { ArrowLeft, Copy, FileUp } from "lucide-react";
import { Badge, Button, Status, useHadi } from "hadi-ui";
import { useState, type ReactNode } from "react";

const M = ({ n, children }: { n: number; children: ReactNode }) => <mark>{children}<sup>{n}</sup></mark>;
const LINES = [
  { n: 1, code: "CS-0023", name: "Core steel, 0.23 mm", po: "P02988", qty: "4,000 KG", old: "2026-11-17", day: "2027-01-04", part: "First part of 7,071 KG" },
  { n: 2, code: "CS-0023", name: "Core steel, 0.23 mm", po: "P02988", qty: "3,071 KG", old: "2026-11-17", day: "2027-01-22", part: "The rest" },
  { n: 3, code: "SP-0100", name: "Steel plate S275, 10 mm", po: "P02966", qty: "3,110 KG", old: "2026-11-17", day: "2027-01-12", part: "First lot" },
  { n: 3, code: "SP-0100", name: "Steel plate S275, 10 mm", po: "P02966", qty: "2,053 KG", old: "2026-12-02", day: "2027-01-12", part: "Second lot" },
  { n: 4, code: "SC-1200", name: "Steel channel UPN 120", po: "P03230", qty: "183.39 KG", old: "2026-10-05", day: null, part: "No day given" },
];
const ORDERS = [
  ["P/MO/26041", "Transformer 500 kVA, 36 kV", "2026-11-13", "SP-0100", "2027-01-13"],
  ["P/MO/26089", "Compact substation 630 kVA", "2026-11-25", "SP-0100", "2027-01-13"],
  ["P/MO/26221", "Transformer 1000 kVA, 36 kV", "2026-12-25", "CS-0023", "2027-01-05"],
  ["P/MO/26233", "Transformer 1000 kVA, 36 kV", "2026-12-31", "CS-0023", "2027-01-05"],
  ["P/MO/26401", "Compact substation 630 kVA", "2027-02-09", "CS-0023", null],
  ["P/MO/26413", "Transformer 1500 kVA, 17.5 kV", "2027-02-11", "CS-0023", null],
  ["P/MO/26437", "Transformer 300 kVA, 17.5 kV", "2027-02-17", "SP-0100", null],
  ["P/MO/26485", "Transformer 2000 kVA, 36 kV", "2027-03-03", "CS-0023", null],
  ["P/MO/26545", "Transformer 1500 kVA, 17.5 kV", "2027-03-16", "SP-0100", null],
  ["P/MO/26557", "Transformer 500 kVA, 36 kV", "2027-03-17", "CS-0023", null],
  ["P/MO/26617", "Transformer 1000 kVA, 36 kV", "2027-04-02", "SP-0100", null],
] as const;

export function Reply() {
  const { format } = useHadi();
  const [on, setOn] = useState([true, true, true, true, false]);
  const n = on.filter(Boolean).length;
  return (
    <div className="nx-scroll rp">
      <header>
        <Button variant="quiet" icon={<ArrowLeft />}>Procurement</Button>
        <h1>A reply from Norrvik Steel</h1>
        <span className="hd-note">Pasted by Ann Planner, 22 Dec, 10:04</span>
        <span className="hd-end"><Button icon={<FileUp />}>Another reply</Button></span>
      </header>
      <div className="rp-two">
        <section className="db-pane rp-mail">
          <header><h2>What they wrote</h2></header>
          <div>
            <p>Dear Ann,</p>
            <p>Regarding your open orders:</p>
            <p>P02988, core steel 0.23 mm: <M n={1}>the first 4,000 kg left our mill today and will be with you on 4 January.</M> <M n={2}>The balance of 3,071 kg follows on 22 January.</M></p>
            <p>P02966, plate 10 mm: <M n={3}>both lots, 5,163 kg together, arrive on 12 January.</M></p>
            <p><M n={4}>For the channel, P03230, we are still waiting for our own supplier and will come back to you next week.</M></p>
            <p>Best regards,<br />Sales office</p>
          </div>
          <footer className="hd-note">Codes, POs and names that Nexus knows, e-mails and phone numbers were hidden from the AI.</footer>
        </section>
        <section className="db-pane rp-lines">
          <header><h2>What Nexus read</h2><span className="hd-note">Compare each line with the words, then keep it</span></header>
          <table className="hd-table">
            <thead><tr><th>Keep</th><th>From</th><th>Material</th><th>PO</th><th data-kind="number">Quantity</th><th>Was due</th><th>New day</th></tr></thead>
            <tbody>{LINES.map((l, i) => (
              <tr key={i} data-none={!l.day || undefined}>
                <td>{l.day ? <input type="checkbox" checked={on[i]} aria-label={`Keep ${l.code} ${l.qty}`} onChange={() => setOn(on.map((x, j) => (j === i ? !x : x)))} /> : null}</td>
                <td><b className="rp-n">{l.n}</b></td>
                <td><b>{l.code}</b><small>{l.name}</small></td>
                <td>{l.po}</td>
                <td data-kind="number"><b>{l.qty}</b><small>{l.part}</small></td>
                <td>{format.date(l.old)}</td>
                <td>{l.day ? <b className="rp-new">{format.date(l.day)}</b> : <Badge tone="warning">Ask again next week</Badge>}</td>
              </tr>
            ))}</tbody>
          </table>
          <footer>
            <Button variant="main">Keep {n} promises</Button>
            <Button icon={<Copy />}>Copy the days for Odoo</Button>
            <span className="hd-note">They show beside the delivery as promised. The plan changes when the next Odoo files have the new days.</span>
          </footer>
        </section>
      </div>
      <section className="db-pane rp-orders">
        <header><h2>If they keep these days, 11 orders get a day to start</h2><span className="hd-note">7 on their planned day, 4 later. 1 order still waits for the channel, and 14 more wait for somebody else as well.</span><span className="hd-end"><Button variant="quiet">Show all 26</Button></span></header>
        <table className="hd-table">
          <thead><tr><th>Order</th><th>Product</th><th>Waits for</th><th>Planned start</th><th>Could start</th><th /></tr></thead>
          <tbody>{ORDERS.map(([ref, product, start, code, can]) => (
            <tr key={ref}><td><b>{ref}</b></td><td>{product}</td><td>{code}</td><td>{format.date(start)}</td><td><b>{format.date(can ?? start)}</b></td><td>{can ? <Status tone="warning">Later than planned</Status> : <Status tone="success">On its day</Status>}</td></tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  );
}

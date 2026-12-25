import { Badge, addDays, daysBetween, useHadi } from "hadi-ui";

/** Days late of each line that came, made up. */
const PAST: Record<string, number[]> = {
  "Norrvik Steel": [4, 9, 12, 15, 18, 19, 21, 22, 24, 27, 31, 33, 40, 52],
  "Hexley Gauges": [2, 6, 8, 11, 13, 14, 17, 20, 25, 38, 61],
  "Amberline Bushings": [0, 3, 5, 7, 9, 10, 12, 14, 15, 19, 28, 33],
  "Dune Wire Works": [-2, 0, 1, 2, 3, 4, 5, 6, 6, 7, 8, 9, 11, 12, 14, 18, 23, 30, 41],
  "Kestrel Insulation": [-3, 0, 1, 2, 4, 5, 6, 8, 9, 16],
  "Palm Oils & Fluids": [-4, -2, -1, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 5, 7, 9],
  "Tarrow Fasteners": [-5, -3, -2, 0, 0, 0, 0, 1, 1, 2, 3, 4, 6],
};
const FEW = [["Okada Tap Changers", 4], ["Meridian Electrical Components…", 2]] as const;
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return Math.round(s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2); };
const COMING = [
  ["SC-1200", "Steel channel UPN 120, hot rolled", "P03164", "Norrvik Steel", "2027-01-10", "2027-01-17", 5],
  ["GT-0150", "Oil temperature gauge, 150 mm dial", "P02922", "Hexley Gauges", "2027-02-10", "2027-02-17", 4],
  ["RB-0025", "Gas relay, 1 inch, with test valve", "P03164", "Hexley Gauges", "2026-12-29", "2027-01-06", 3],
  ["BM-0170", "Bushing, medium voltage, 17.5 kV", "P02955", "Amberline Bushings", "2027-03-02", "2027-03-09", 3],
  ["CP-1206", "Paper covered copper strip, 12 x 6 mm", "P03054", "Dune Wire Works", "2027-01-20", "2027-01-24", 2],
  ["PB-0030", "Pressboard sheet, 3 mm", "P03021", "Kestrel Insulation", "2027-01-28", "2027-02-14", 0],
  ["PK-0120", "Kraft insulating paper, 0.12 mm", "P02999", "Kestrel Insulation", "2027-02-18", "2027-03-05", 0],
  ["OM-0001", "Mineral oil, uninhibited", "P03065", "Palm Oils & Fluids", "2027-01-26", "2027-02-08", 0],
  ["FN-0012", "Nut M12, galvanised", "P03186", "Tarrow Fasteners", "2027-01-05", "2027-01-19", 0],
  ["FB-1660", "Bolt M16 x 60, galvanised", "P03098", "Tarrow Fasteners", "2027-01-25", "2027-02-10", 0],
  ["TC-0007", "Tap changer, off load, 7 positions", "P03098", "Okada Tap Changers", "2027-01-19", "2027-01-28", null],
] as const;
const FROM = "2026-12-22", TO = "2027-03-22";
const at = (day: string) => `${(daysBetween(FROM, day) / daysBetween(FROM, TO)) * 100}%`;
const MONTHS = [["Jan", "2027-01-01"], ["Feb", "2027-02-01"], ["Mar", "2027-03-01"]] as const;
const LOW = -10, HIGH = 65;
const x = (d: number) => `${((d - LOW) / (HIGH - LOW)) * 100}%`;

export function Usual() {
  const { format } = useHadi();
  return (
    <div className="nx-scroll us">
      <section className="db-pane">
        <header><h2>17 orders rest on a day that the supplier usually misses</h2><span className="hd-note">Deliveries with a day still to come. A guess from the past, which changes no order and no state.</span></header>
        <table className="hd-table">
          <thead><tr><th style={{ width: "23%" }}>Delivery</th><th>Supplier</th><th style={{ width: "6%" }}>Says</th><th style={{ width: "10%" }}>Usually</th><th style={{ width: "6%" }}>Likely</th><th className="us-time"><span className="us-axis">{MONTHS.map(([m, d]) => <i key={m} style={{ insetInlineStart: at(d) }}>{m}</i>)}</span></th><th data-kind="number">Orders at risk</th></tr></thead>
          <tbody>{COMING.map(([code, name, po, who, due, need, orders]) => {
            const late = PAST[who] ? median(PAST[who]) : null;
            const likely = late === null ? null : addDays(due, Math.max(0, late));
            return (
              <tr key={code + po} data-risk={orders ? "" : undefined}>
                <td><b>{code}</b> <span className="hd-muted">{po}</span><small>{name}</small></td>
                <td>{who}</td>
                <td>{format.dateShort(due)}</td>
                <td>{late === null ? <span className="hd-muted">Not known yet</span> : late > 0 ? `${late} days late` : "On its day"}</td>
                <td>{likely ? <b>{format.dateShort(likely)}</b> : "—"}</td>
                <td className="us-time"><span className="us-line">
                  {MONTHS.map(([m, d]) => <i key={m} className="us-month" style={{ insetInlineStart: at(d) }} />)}
                  {likely && <i className="us-slip" style={{ insetInlineStart: at(due), inlineSize: `calc(${at(likely)} - ${at(due)})` }} />}
                  <i className="us-due" style={{ insetInlineStart: at(due) }} />
                  {likely && likely !== due && <i className="us-likely" style={{ insetInlineStart: at(likely) }} />}
                  <i className="us-need" style={{ insetInlineStart: at(need) }} />
                </span></td>
                <td data-kind="number">{orders === null ? "—" : orders ? <b data-tone="danger">{orders}</b> : 0}</td>
              </tr>
            );
          })}</tbody>
        </table>
        <ul className="db-key us-key"><li><i className="us-due" />The day it says</li><li><i className="us-likely" />The likely day</li><li><i className="us-need" />The first order needs it</li></ul>
      </section>
      <section className="db-pane us-who">
        <header><h2>How late each supplier usually is</h2></header>
        <p className="hd-note">Each dot is a delivery that came. The line is the middle one.</p>
        <ul>
          {Object.entries(PAST).map(([who, v]) => (
            <li key={who}>
              <span><b>{who}</b><small>{v.length} deliveries</small></span>
              <span className="us-dots"><i className="us-zero" style={{ insetInlineStart: x(0) }} />{v.map((d, i) => <i key={i} data-late={d > 0 || undefined} style={{ insetInlineStart: x(d), insetBlockStart: `${50 + (v.filter((y, j) => j < i && Math.abs(y - d) < 2).length % 3 - 0) * 14}%` }} />)}<i className="us-mid" style={{ insetInlineStart: x(median(v)) }} /></span>
              <strong>{median(v) > 0 ? `${median(v)} days` : "On its day"}</strong>
            </li>
          ))}
          {FEW.map(([who, n]) => <li key={who} data-few><span><b>{who}</b></span><span className="us-few"><i style={{ inlineSize: `${n * 10}%` }} /></span><span className="hd-note">{n} of 10 needed</span></li>)}
        </ul>
        <footer className="hd-note">Learned from 38 plans. A line that left the files counts as delivered: Nexus cannot tell it from one that was cancelled.</footer>
      </section>
      <p className="hd-sr"><Badge>drawing</Badge></p>
    </div>
  );
}

import { to } from "../addresses";
import { reports, type Reports } from "../api/reports";
import { Plate } from "../Models";
import { REPORTS_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Rows, story, Strip } from "./kit";

const PARTS = ["confirm", "short", "covered", "late", "ready"] as const;
export const ofReports = story<Reports>({
  sign: <Plate />,
  // The list of the page is always of the months a plan opens with.
  read: ({ revision, plan }) => reports(revision, plan.defaultMonths),
  tell({ reports: all }, of) {
    const { format } = of;
    const { asks, now, means, decide } = SAYS;
    const full = all.filter((r) => r.rows).sort((a, b) => b.rows - a.rows);
    /** The short ones are read first: they are what somebody has to act on. */
    const brief = full.toReversed();
    return {
      asks: {
        lit: [".nx-says", ".hd-pagebar-views"],
        title: asks.title(all.length, format.number(all.length)),
        text: asks.text,
        drawn: <Strip format={format} parts={[{ id: "full", part: "ready", n: full.length, label: asks.full }, { id: "empty", part: "none", n: all.length - full.length, label: asks.empty }]} />,
      },
      now: {
        title: full[0] ? now.title(full[0].name, format.number(full[0].rows), full[0].rows) : now.none,
        text: now.text,
        drawn: full.length > 0 && <Rows format={format} rows={full.slice(0, 5).map((r, i) => ({ id: r.id, part: PARTS[i], n: r.rows, label: r.name, why: r.one }))} />,
      },
      means: {
        title: brief[0] ? means.title(brief[0].name, format.number(brief[0].rows), brief[0].rows) : means.none,
        text: means.text,
        drawn: brief.length > 0 && <Rows format={format} rows={brief.slice(0, 5).map((r, i) => ({ id: r.id, part: PARTS[i], n: r.rows, label: r.name, why: r.whom }))} />,
      },
      decide: decided(of, SAYS.next, brief.slice(0, 4).map((r, i) => ({ id: r.id, part: PARTS[i]!, n: r.rows, says: decide.send(r.name), why: r.whom, href: to.report(r.id) }))),
    };
  },
});

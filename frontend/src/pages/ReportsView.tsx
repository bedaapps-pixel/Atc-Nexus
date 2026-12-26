import { ArchiveRestore, Plus, Undo2 } from "lucide-react";
import { Badge, Button, Link as HadiLink, Popover, useHadi, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { use, useMemo } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router";
import { isOpen, to } from "../addresses";
import type { ApiError } from "../api/call";
import { reports, type MyReports, type ReportListed } from "../api/reports";
import { may } from "../api/session";
import { ofReports, type OfReports } from "../api/views";
import { OpenAsk } from "../ask";
import { FindsAgain, useAct, useAnswer, useList, useLoad } from "../hooks";
import { REPORT_PAGE } from "../kept";
import { backOnList, isBuilt, isTheirs, undoIt, rowsIn, useMine } from "../my-reports";
import { List, spanOf, Top, type PageProps } from "../parts";
import { rangeOf } from "../range";
import { inList } from "../quantity";
import { MY, REPORTS } from "../words/reports";
import { builtOf, Strip } from "./ReportLook";
import { ReportTabs } from "./ReportTabs";

/** Before each report had an address of its own its name stood behind the one of this page (T090). Such a link goes on leading to it, with all that is in it. */
export function ReportsView(props: PageProps) {
  const [at] = useSearchParams();
  const { state } = useLocation();
  const id = at.get("report");
  if (!id) return <All {...props} />;
  const rest = new URLSearchParams([...at].filter(([name]) => name !== "report"));
  return <Navigate to={{ pathname: to.report(id), search: String(rest) }} state={state} replace />;
}

/** What each of them is for, and the way to it and to its views (p19, T114). */
function All({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const answer = useAnswer(String(plan.revision), () => reports(plan.revision, plan.defaultMonths), onStop);
  // Without the person's own views the list is still worth something, so it waits for them no longer than it has to.
  const own = useLoad("own", ofReports, onStop);
  const list = useList("reports", plan.revision);
  const { mine } = useMine(plan.revision, onStop, plan.defaultMonths, true);
  const ask = use(OpenAsk);
  const columns = useMemo(() => columnsOf(own.data, format, mine), [own.data, format, mine]);
  const read = answer.data?.reports;
  const all = useMemo(() => read && [...builtOf(mine), ...read], [read, mine]);
  const rows = useMemo(() => all?.filter((r) => !mine.removed.includes(r.id)).map((r) => asMine(r, mine)), [all, mine]);
  const removed = (all ?? []).flatMap((r) => [r, ...r.views]).filter((r) => mine.removed.includes(r.id)).map(({ id, name }) => ({ id, name: mine.names[id] ?? name }));
  return (
    <DataPage
      title={REPORTS.all}
      strip={<><Top title={REPORTS.all} views={may(user, "assistant") && isOpen(to.mine()) ? <ReportTabs value="all" /> : <p className="nx-says">{REPORTS.says}</p>} plan={plan} active={active} mayPublish={user.mayPublish} />{removed.length > 0 && <OffList all={removed} gone={mine.gone} undo={mine.undo} onStop={onStop} />}</>}
      table={
        <div className="nx-cards">
          <FindsAgain value>
          <List
            list={list}
            answer={answer}
            failed={REPORTS.notRead}
            mayPublish={user.mayPublish}
            plain
            toolbar={ask && <Button className="nx-build" icon={<Plus />} title={MY.buildMeans} onClick={() => ask.begin(MY.begins)}>{MY.build}</Button>}
            label={REPORTS.all}
            columns={columns}
            rows={rows ?? []}
            rowKey={(r) => r.id}
            noun={{ one: "report", other: "reports" }}
            phone="cards"
            zoom={false}
            note={answer.data && REPORTS.opensOn(spanOf(rangeOf(answer.data.months[0]!, answer.data.months.length), format))}
          />
          </FindsAgain>
        </div>
      }
    />
  );
}

/** As the person had Ask AI name it, with the rows that it shows them. */
const asMine = (r: ReportListed, mine: MyReports): ReportListed => ({
  ...r, name: mine.names[r.id] ?? r.name, one: mine.lines[r.id] ?? r.one, rows: rowsIn(r, mine), views: r.views.filter((v) => !mine.removed.includes(v.id)).map((v) => ({ ...v, name: mine.names[v.id] ?? v.name })),
});

/** Those that the person took off the list. Nothing of them is deleted, so each comes back with a press. */
function OffList({ all, gone, undo, onStop }: { all: { id: string; name: string }[]; gone: string[]; undo: MyReports["undo"]; onStop: (e: ApiError) => void }) {
  const { busy, fault, act } = useAct(onStop);
  const { format } = useHadi();
  const last = all.filter((r) => gone.includes(r.id));
  const before = last.find((r) => undo[r.id]);
  const built = last.filter((r) => isBuilt(r.id)).length;
  const list = (
    <Popover label={MY.removedTitle} trigger={<Button variant="quiet" icon={<ArchiveRestore />}>{MY.removed(format.number(all.length))}</Button>}>
      <div className="nx-off-list">
        <p className="hd-note">{MY.removedMeans}</p>
        <ul>{all.map((r) => <li key={r.id}><HadiLink className="hd-link" href={to.report(r.id)}>{r.name}</HadiLink><Button busy={busy} aria-label={MY.backOf(r.name)} onClick={() => void act(() => backOnList(r.id))}>{MY.back}</Button></li>)}</ul>
      </div>
    </Popover>
  );
  if (!last.length) return <div className="nx-off-line">{list}{fault && <span role="alert">{fault}</span>}</div>;
  return (
    <Strip sign={<ArchiveRestore aria-hidden />} says={MY.gone(last.map((r) => r.name).join(", "))} means={MY.goneMeans[!built ? "nexus" : built < last.length ? "both" : "built"]} fault={fault}>
      {before && <Button variant="quiet" icon={<Undo2 />} title={MY.undoes(undo[before.id]!)} busy={busy} onClick={() => void act(() => undoIt(before.id))}>{MY.undo}</Button>}
      {list}
    </Strip>
  );
}

function columnsOf(own: OfReports | null, format: Format, mine: MyReports): Column<ReportListed>[] {
  const badge = (id: string) => {
    if (isTheirs(id, mine)) return <small>{isBuilt(id) ? <Badge tone="success">{MY.mine}</Badge> : <Badge tone="info">{MY.mark}</Badge>}</small>;
    return mine.everyone[id]?.own === false && <small><Badge>{isBuilt(id) ? MY.forAll : MY.markAll}</Badge></small>;
  };
  /** With its ready-made views, each of which keeps views and has a file of its own. */
  const ids = (r: ReportListed) => [r.id, ...r.views.map((v) => v.id)];
  const said = (id: string, header: string, value: (r: ReportListed) => string, width: number): Column<ReportListed> => ({ id, header, value, width, cell: (r) => <span className="nx-few">{value(r)}</span> });
  const taken = (r: ReportListed) => ids(r).map((id) => own?.taken[REPORT_PAGE(id)] ?? "").sort().at(-1)!;
  const columns: Column<ReportListed>[] = [
    { id: "name", header: REPORTS.report, value: (r) => r.name, width: 170, pinned: true, cell: (r) => (
      <span className="nx-two"><HadiLink className="hd-link nx-few" href={to.report(r.id)}><strong>{r.name}</strong></HadiLink>{badge(r.id)}</span>
    ) },
    said("one", REPORTS.one, (r) => r.one, 214),
    said("whom", REPORTS.whom, (r) => r.whom, 206),
    said("page", REPORTS.page, (r) => r.page, 170),
    { id: "rows", header: REPORTS.rows, value: (r) => r.rows, kind: "number", width: 84, cell: (r) => r.rows !== null && <strong>{inList(r.rows)}</strong> },
    {
      id: "views", header: REPORTS.views, value: (r) => r.views.length, width: 216,
      cell: (r) => {
        const all = [
          ...r.views.map((v) => ({ name: v.name, href: to.report(v.id) })),
          ...ids(r).flatMap((id) => (own?.views[REPORT_PAGE(id)] ?? []).map((v) => ({ name: v.name, href: to.report(id, { kept: v.id }) }))),
        ];
        return <span className="nx-reads">{all.length ? all.map((v) => <HadiLink key={v.href} className="hd-link" href={v.href}>{v.name}</HadiLink>) : "—"}</span>;
      },
    },
    { id: "taken", header: REPORTS.taken, value: taken, width: 110, cell: (r) => <span className="nx-day" title={REPORTS.takenMeans}>{taken(r) ? format.date(taken(r)) : "—"}</span> },
  ];
  return columns.map((c) => ({ ...c, sortable: false, filterable: false }));
}

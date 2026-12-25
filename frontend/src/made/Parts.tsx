/** The shared parts by themselves, each in its states, to be looked at and tested before a page needs them: /parts. */
import { HadiProvider, PageBar, Section, SearchInput, ToastProvider, type Theme } from "hadi-ui";
import { useState, type AnchorHTMLAttributes, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link as RouterLink } from "react-router";
import "hadi-ui/fonts.css";
import "hadi-ui/styles.css";
import "../app.css";
import "../mark.css";
import "../menu.css";
import "../strip.css";
import { to } from "../addresses";
import { look } from "../look";
import { Code, CopyText, Day, Do, Excel, NoPlan, Period, PlanLine, To, Views, Waits } from "../parts";
import { CUTOFF, TODAY } from "./plant";

const Link = ({ href, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <RouterLink to={href} {...p} />;
const plan = { revision: 7, today: TODAY, staleAfter: 4, defaultMonths: 6, upload: null, published: [], working: true, written: 1, judging: "ready" as const, excluded: 0 };
const active = { cutoff: CUTOFF } as Parameters<typeof PlanLine>[0]["active"];
const Row = ({ name, children }: { name: string; children: ReactNode }) => <Section title={name} level={2}>{children}</Section>;

function Parts() {
  const [view, setView] = useState("ready");
  const [months, setMonths] = useState(6);
  const [said, say] = useState("");
  const tabs = (count: (n: number) => number | null) => [["ready", "Ready Now", 81], ["short", "Uncovered Shortage", 7], ["all", "All", 1240]].map(([value, label, n]) => ({ value: String(value), label: String(label), count: count(Number(n)) }));
  const age = (cutoff: string) => <PlanLine plan={plan} active={{ ...active, cutoff }} mayPublish />;
  return (
    <main className="nx-scroll nx-page" aria-label="Shared parts">
      <h1>Shared parts</h1>
      <PageBar
        label="MO Readiness: views and filters"
        views={<Views label="Views with their numbers" value={view} onChange={setView} tabs={tabs((n) => n)} />}
        filters={<><SearchInput label="Search" placeholder="Order, product or sales line" value="" onChange={() => undefined} /><Period months={months} plan={plan} onChange={(m) => setMonths(Number(m ?? 6))} /></>}
        actions={age(CUTOFF)}
      />
      <Row name="Numbers that are late"><Views label="Views whose numbers are late" value={view} onChange={setView} tabs={tabs(() => null)} /></Row>
      <Row name="Data too old">{age("2026-12-10")}</Row>
      <Row name="The file of a list"><Excel busy={false} onWrite={() => say("Export was pressed.")} /></Row>
      <Row name="A day"><div className="hd-row"><Day day="2026-09-15" from={CUTOFF} /><Day day="2027-02-10" from={CUTOFF} /><Day day={null} from={CUTOFF} /></div></Row>
      <Row name="What to do">
        <div className="hd-row">
          <Do of="P/MO/26001" onOpen={() => say("The panel of P/MO/26001 opens.")}>Buy 4 materials</Do>
          <Do of="P/MO/26004" more={["Ask Hexley Gauges for a date", "Start P/MO/26003"]} onOpen={() => say("The panel of P/MO/26004 opens.")}>Ask for 2 dates</Do>
        </div>
      </Row>
      <Row name="A code"><div className="hd-row"><Code>P/MO/26001</Code><Code>TERM-CUAL-630-M16X60-SN-STUD-LONG</Code></div></Row>
      <Row name="Links to other pages"><div className="hd-row"><To href={to.orders({ view: "all" })} or="12 orders">12 orders</To><To href={to.data()}>Data</To></div></Row>
      <Row name="A text to send">
        <CopyText text={"Dear Hexley Gauges,\n\nThese are late. Please give a new date:\n- P02900: GL-0100, Oil level gauge, magnetic, 100 mm, 41 PC, was due 2026-09-15\n\nThank you."} label="Copy the message" done="The message is copied." onCopied={() => say("The page may write down that it was copied.")} />
      </Row>
      <Row name="The steps are worked out"><Waits of="pending" mayPublish /></Row>
      <Row name="The steps cannot be worked out"><Waits of="never" mayPublish /></Row>
      <Row name="No plan"><NoPlan title="MO Readiness" mayPublish may="Nexus works out what each order waits for from four files of Odoo." reads="" /></Row>
      <Row name="No plan, for whoever reads"><NoPlan title="MO Readiness" mayPublish={false} may="" reads="What each order waits for shows here when a plan is published." /></Row>
      <p role="log" aria-label="What was pressed">{said}</p>
    </main>
  );
}

const theme = (new URLSearchParams(location.search).get("theme") ?? "system") as Theme;
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <HadiProvider fullPage locale="en-GB" density="compact" theme={theme} look={look} link={Link}>
      <ToastProvider><Parts /></ToastProvider>
    </HadiProvider>
  </BrowserRouter>,
);

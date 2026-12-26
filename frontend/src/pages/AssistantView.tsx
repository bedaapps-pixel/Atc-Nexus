import { Button, Checkbox, DataTable, Empty, Failed, Field, Loading, Notice, NumberInput, PageBar, Person, Progress, SearchInput, Section, Status, Switch, useHadi, useMedia, useToast, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useState } from "react";
import { photoOf } from "../api/accounts";
import { aiSettings, setLimits, setPerson, setVoice, type AiPerson, type AiSettings } from "../api/ai";
import type { ApiError } from "../api/call";
import type { User } from "../api/session";
import { useAct, useLoad, useTold, useView } from "../hooks";
import { wordsOf } from "../search";
import { AI_SETTINGS as SAYS, AI_STATE, QUESTIONS } from "../words/ai";
import { isOn } from "../switches";
import { VOICE_SETTINGS } from "../words/voice";
import { ACCOUNT_ROWS, ROLES } from "../words/team";
import { SettingsTabs } from "./SettingsTabs";

/** What the assistant may cost, and who may ask it. A Super Admin sets both here. The key itself stands on the server alone. */
export function AssistantView({ user, onStop }: { user: User; onStop: (e: ApiError) => void }) {
  const phone = useMedia("(max-width: 640px)");
  const toast = useToast();
  const view = useView();
  const loaded = useLoad("assistant", aiSettings, onStop);
  const [data, setTold] = useTold(loaded);
  const { busy, fault, act } = useAct((e) => { if (e.code === "changed") loaded.again(); onStop(e); });
  const [switched, setSwitched] = useState<number | null>(null);
  const tell = (now: AiSettings, said: string) => { setTold(now); toast(said); };

  const turn = (p: AiPerson, on: boolean) => {
    setSwitched(p.id);
    void act(() => setPerson(p.id, on), (now) => tell(now, (on ? SAYS.opened : SAYS.closed)(p.fullName))).finally(() => setSwitched(null));
  };
  const columns: Column<AiPerson>[] = [
    { id: "person", header: SAYS.columns.person, value: (p) => p.fullName, cell: (p) => <Person name={p.fullName} picture={photoOf(p)} />, width: 260, pinned: true, filterable: false },
    { id: "role", header: SAYS.columns.role, value: (p) => ROLES[p.role], width: 160 },
    { id: "on", header: SAYS.columns.on, value: (p) => (p.on ? SAYS.yes : SAYS.no), cell: (p) => p.byRole ? <Status tone="success">{SAYS.withRole}</Status> : <Switch label={SAYS.on(p.fullName)} hideLabel checked={p.on} busy={busy && switched === p.id} disabled={busy} onChange={(on) => turn(p, on)} />, width: 160 },
    { id: "files", header: SAYS.columns.files, value: (p) => (p.files ? SAYS.yes : SAYS.no), width: 160 },
    { id: "asks", header: SAYS.columns.asks, value: (p) => p.asks, kind: "number", width: 190, total: "sum", filterable: false },
    { id: "cost", header: SAYS.columns.cost, value: (p) => p.cost, cell: (p) => dollars(p.cost), kind: "number", width: 190, total: (rows) => dollars(rows.reduce((sum, p) => sum + p.cost, 0)), filterable: false },
  ];
  const text = view.get("q");
  const rows = (data?.people ?? []).filter((p) => wordsOf(text)(p.fullName));
  return (
    <DataPage
      title={SAYS.title}
      strip={<PageBar label={`${SAYS.title}: views`} views={<SettingsTabs value="assistant" user={user} />} />}
      table={
        <div className="nx-scroll nx-ai" role="region" aria-label={SAYS.title} tabIndex={0}>
          {fault && <Notice tone="danger">{fault}</Notice>}
          {data ? (
            <>
              <Limits key={data.version} data={data} busy={busy} onSave={(month, day) => void act(() => setLimits(data.version, month, day), (now) => tell(now, SAYS.saved))} />
              {isOn("voice") && (
                <Section title={VOICE_SETTINGS.title}>
                  <Switch label={VOICE_SETTINGS.on} checked={data.voice} disabled={busy} onChange={(on) => void act(() => setVoice(on), (now) => tell(now, on ? VOICE_SETTINGS.opened : VOICE_SETTINGS.closed))} />
                  <p className="hd-note">{VOICE_SETTINGS.where}</p>
                </Section>
              )}
              <Section title={SAYS.people}>
                <DataTable
                  label={SAYS.people}
                  toolbar={<SearchInput label="Search the people" placeholder={SAYS.search} value={view.typed} onChange={view.type} />}
                  columns={columns}
                  rows={rows}
                  rowKey={(p) => String(p.id)}
                  noun={ACCOUNT_ROWS}
                  zoom={false}
                  phone={phone ? "cards" : undefined}
                  empty={<Empty title={SAYS.noneFits} />}
                />
                <p className="hd-note">{SAYS.foot}</p>
              </Section>
            </>
          ) : loaded.error && !loaded.busy ? (
            <Failed title={SAYS.failed} onRetry={loaded.again}>{loaded.error.message}</Failed>
          ) : (
            <Loading rows={12} />
          )}
        </div>
      }
    />
  );
}

const nf = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dollars = (n: number) => nf.format(n);

function Limits({ data, busy, onSave }: { data: AiSettings; busy: boolean; onSave: (month: number | null, day: number | null) => void }) {
  const { format } = useHadi();
  const [month, setMonth] = useState(data.month.most);
  const [day, setDay] = useState(data.day);
  /** The box of a limit that is typed anew, for “no limit”. */
  const [bare, setBare] = useState({ month: data.month.most === null, day: data.day === null });
  const { spent, most, near, asks } = data.month;
  const next = { month: bare.month ? null : month, day: bare.day ? null : day };
  const missing = (!bare.month && month === null) || (!bare.day && day === null);
  const same = next.month === most && next.day === data.day;
  const state = data.trouble === "none" ? "none" : !data.there ? "off" : data.trouble || "works";
  return (
    <div className="nx-ai-limits">
      <Section title={SAYS.state}>
        <Status tone={state === "works" ? "success" : state === "none" || state === "off" ? "warning" : "danger"}>{AI_STATE[state]}</Status>
        <Progress label={SAYS.used} value={Math.min(spent, most ?? spent)} of={most || Math.max(spent, 1)} tone={most !== null && spent >= most ? "danger" : near ? "warning" : undefined} words={SAYS.spent(dollars(spent), most === null ? null : dollars(most))} />
        <p className="hd-note">{SAYS.asked(format.count(asks, QUESTIONS))}. {SAYS.rated(format.number(data.rated.good), format.number(data.rated.wrong))}.</p>
      </Section>
      <Section title={SAYS.limits}>
        <form className="nx-ai-form" data-unsaved={!same || undefined} onSubmit={(e) => { e.preventDefault(); if (!same && !missing && !busy) onSave(next.month, next.day); }}>
          <div>
            <Field label={SAYS.month} hint={SAYS.monthHint}><NumberInput unit="$" min={0} value={bare.month ? null : month} disabled={bare.month} onChange={setMonth} /></Field>
            <Checkbox label={SAYS.none} checked={bare.month} onChange={(e) => setBare({ ...bare, month: e.target.checked })} />
          </div>
          <div>
            <Field label={SAYS.day} hint={SAYS.dayHint}><NumberInput min={1} value={bare.day ? null : day} disabled={bare.day} onChange={setDay} /></Field>
            <Checkbox label={SAYS.none} checked={bare.day} onChange={(e) => setBare({ ...bare, day: e.target.checked })} />
          </div>
          <Button type="submit" variant="main" busy={busy} disabled={same || missing}>{SAYS.save}</Button>
        </form>
      </Section>
    </div>
  );
}

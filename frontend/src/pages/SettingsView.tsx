import { Button, Checkbox, Empty, Failed, Field, Loading, Notice, PageBar, SearchInput, Section, Status, TextInput, useConfirm, useHadi, useMedia, useToast, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ofKey } from "../addresses";
import { helped, type ApiError } from "../api/call";
import { countAgain, exclude, excludedExcel, find, list, listThere, look, MOST, WHY_MOST, type ExcludedList, type ExcludedRow, type Key, type Look } from "../api/excluded";
import { keyOf } from "../api/materials";
import type { State } from "../api/orders";
import { may, type User } from "../api/session";
import { Chooser } from "../Chooser";
import { useAct, useAnswer, useList, useSettled, useView } from "../hooks";
import { SidePanel } from "../Panel";
import { Bar, List, OrderName, Top, useExcel, type PageProps } from "../parts";
import { useOffer, type Outcome } from "../ring/offers";
import { wordsOf } from "../search";
import { MATERIALS, NO_FILTERS, ORDERS } from "../words";
import { SettingsTabs } from "./SettingsTabs";
import { STATE } from "../words/orders";
import { BACK, EFFECT, EXCLUDED_ROWS, FORM, LIST, named } from "../words/settings";

/** `open` in the address: the form that excludes materials. */
const ADD = "add";
/** One is called by its code. */
const called = (of: Key[], format: Format) => (of.length === 1 ? of[0]!.code : format.count(of.length, MATERIALS));

/** What holds for everybody who uses Nexus. Its first view is the list of excluded materials (T084; R042 to R044). */
export function SettingsView({ plan, active, user, onStop, onChange }: PageProps) {
  const { format } = useHadi();
  const view = useView();
  const toast = useToast();
  const excel = useExcel(onStop);
  const phone = useMedia("(max-width: 640px)");
  const [confirm, dialog] = useConfirm();
  const text = view.get("q");
  const table = useList("excluded", plan.revision);
  const answer = useAnswer(String(plan.revision), list, onStop);
  /** The list that a change of this window answered with, or a refusal: newer than what was read before it. */
  const [told, setTold] = useState<ExcludedList | null>(null);
  const data = told && !(answer.data && answer.data.version >= told.version) ? told : answer.data;
  const { busy, fault, act } = useAct((e) => {
    setTold((before) => listThere(e) ?? before);
    onStop(e);
  });

  const all = useMemo(() => data?.rows ?? [], [data]);
  const rows = useMemo(() => {
    const fits = wordsOf(text);
    return all.filter((r) => fits(r.code, r.name, r.why, r.by));
  }, [all, text]);

  const changed = (next: ExcludedList, said: string) => {
    setTold(next);
    toast(said);
    onChange(); // the plan is judged again, and the frame waits for it
  };
  /** `withAi`: Ask AI asks for it, and the person presses. */
  const back = async (of: ExcludedRow[], clear?: () => void, withAi = false): Promise<Outcome> => {
    const what = called(of, format);
    const orders = of.length === 1 && of[0]!.orders ? format.count(of[0]!.orders, ORDERS) : null;
    if (!(await confirm({ title: BACK.title(what), body: BACK.body(of.length, orders), confirm: BACK.button }))) return "left";
    let out: Outcome = "fault";
    await act(() => helped(withAi, () => countAgain(of, data!.version)), (next) => {
      out = "done";
      clear?.();
      changed(next, BACK.done(what, of.length));
    });
    return out;
  };

  const filters = <SearchInput label="Search the excluded materials" placeholder={LIST.search} value={view.typed} onChange={view.type} />;
  const mayExclude = may(user, "leave_out");
  const adding = mayExclude && view.open === ADD;
  // The question goes with its page, and nobody answers it then.
  const gone = useRef<() => void>(undefined);
  useEffect(() => () => gone.current?.(), []);
  useOffer("countAgain", mayExclude && data ? (keys) => {
    const of = data.rows.filter((r) => keys.includes(keyOf(r)));
    if (of.length !== keys.length) return null;
    return Promise.race([back(of, undefined, true), new Promise<Outcome>((tell) => { gone.current = () => tell("left"); })]);
  } : undefined);
  return (
    <>
      {dialog}
      <DataPage
        title="Settings"
        strip={
          <>
            <Top
              title="Settings"
              views={<SettingsTabs value="excluded" user={user} excluded={data ? data.rows.length : answer.busy ? null : undefined} />}
              filters={filters}
              shows={text && `“${text}”`}
              on={text ? 1 : 0}
              plan={plan}
              active={active}
              mayPublish={user.mayPublish}
              fault={fault || excel.fault}
            />
            {!!data?.alike.length && (
              <Notice action={mayExclude && !adding && <Button onClick={() => view.show(ADD)}>{LIST.look(data.alike.length)}</Button>}>{LIST.alike(data.alike.length, named(data.alike.map((a) => a.code)))}</Notice>
            )}
          </>
        }
        table={
          <div className="nx-cards">
            <List
              list={table}
              excel={{ onWrite: () => excel.write(rows.length, EXCLUDED_ROWS, () => excludedExcel(plan.revision, text)), busy: excel.busy }}
              answer={{ ...answer, data }}
              failed="The list of excluded materials could not be read"
              mayPublish={user.mayPublish}
              label={LIST.title}
              toolbar={<>{mayExclude && <Button variant="main" onClick={() => view.show(ADD)}>{LIST.add}</Button>}<Bar>{filters}</Bar></>}
              columns={columnsOf(format, phone, mayExclude ? { busy, onBack: (r) => void back([r]) } : undefined)}
              rows={rows}
              rowKey={keyOf}
              noun={MATERIALS}
              plain={phone}
              phone="cards"
              bulk={mayExclude && !phone ? (of, clear) => <Button busy={busy} onClick={() => void back(of, clear)}>{BACK.many(format.count(of.length, MATERIALS))}</Button> : undefined}
              empty={all.length ? <Empty title={LIST.noneFits} action={<Button onClick={() => view.set({ q: null })}>{NO_FILTERS}</Button>} /> : <Empty title={LIST.none}>{LIST.noneMeans}</Empty>}
              note={LIST.foot}
            />
          </div>
        }
        panel={
          adding && data && (
            <ExcludePanel
              key={view.get("of")}
              plan={plan}
              list={data}
              pick={view.get("of")}
              onStop={onStop}
              onThere={setTold}
              onDone={changed}
              // Opened by a link from another page it is no step of its own here.
              onClose={() => (view.get("of") ? view.set({ open: null, of: null }) : view.close())}
            />
          )
        }
      />
    </>
  );
}

/** Before the first plan there is nothing to exclude, and the other views are reached from here all the same: the accounts are made first (T119). */
export function SettingsBegin({ user, children }: { user: User; /** What the frame says while there is no plan. */ children: ReactNode }) {
  return <DataPage title="Settings" strip={<PageBar label="Settings: views" views={<SettingsTabs value="excluded" user={user} />} />} table={children} />;
}

/** Nothing of it can be filtered from its head, so that Export writes what the page shows. */
function columnsOf(format: Format, phone: boolean, change?: { busy: boolean; onBack: (r: ExcludedRow) => void }): Column<ExcludedRow>[] {
  const own = { filterable: false };
  const { columns: say } = LIST;
  return [
    {
      id: "code", header: say.code, value: (r) => r.code, width: 150, pinned: true, ...own,
      cell: (r) => <span className="nx-two"><strong>{r.code}</strong><small className="hd-note">{r.uom}</small></span>,
    },
    {
      id: "name", header: say.name, value: (r) => r.name, width: phone ? 200 : 300, ...own,
      cell: (r) => <span className="nx-two nx-since">{r.name && <span>{r.name}</span>}{LIST.there[r.there] && <small className="hd-note">{LIST.there[r.there]}</small>}</span>,
    },
    { id: "why", header: say.why, value: (r) => r.why, cell: (r) => <span className="nx-since">{r.why}</span>, width: 240, ...own },
    { id: "since", header: say.since, kind: "date", value: (r) => r.at, cell: (r) => <span className="nx-two"><span className="nx-day">{format.date(r.at)}</span><small className="hd-note">{r.by}</small></span>, width: 130, ...own },
    { id: "orders", header: say.orders, kind: "number", value: (r) => r.orders, cell: (r) => (r.orders === null ? LIST.notKnown : format.number(r.orders)), width: 150, ...own },
    ...(change
      ? [{ id: "back", header: "", value: () => "", cell: (r: ExcludedRow) => <Button aria-label={`${BACK.button}: ${r.code}`} disabled={change.busy} onClick={() => change.onBack(r)}>{BACK.button}</Button>, width: 150, sortable: false, ...own }]
      : []),
  ];
}

// ------------------------------------------------------------------ adding to it

/** Typed letters are sent when the next one does not come for so long. */
const PAUSE = 250;
type Tick = Key & { name: string; orders?: number | null; excluded?: boolean };

interface PanelProps {
  plan: PageProps["plan"];
  list: ExcludedList;
  /** `code|unit` that a link asked for: it is ticked as soon as it is found. */
  pick: string;
  onStop: (e: ApiError) => void;
  /** The list as it stands there now, after a refusal. */
  onThere: (next: ExcludedList) => void;
  onDone: (next: ExcludedList, said: string) => void;
  onClose: () => void;
}
/** Finds materials, and excludes those that are ticked. It says what becomes of the orders before anything is saved. */
function ExcludePanel({ plan, list: now, pick, onStop, onThere, onDone, onClose }: PanelProps) {
  const { format } = useHadi();
  const [text, setText] = useState(pick.split("|")[0]!);
  const asked = useSettled(text, PAUSE);
  const [category, setCategory] = useState("");
  const [picked, setPicked] = useState<ReadonlyMap<string, Tick>>(new Map());
  const [why, setWhy] = useState("");
  const [missing, setMissing] = useState("");
  /** What Ask AI filled in. Once none of it is there any more, the form is the person's own. */
  const [byAi, setByAi] = useState<{ keys: string[]; why: string }>({ keys: [], why: "" });
  const withAi = byAi.keys.some((key) => picked.has(key)) || (!!byAi.why && why === byAi.why);
  const box = useRef<HTMLInputElement>(null);

  const there = useMemo(() => new Set(now.rows.map(keyOf)), [now]);
  const waiting = useRef(pick);
  const words = asked.trim();
  const found = useAnswer(words || category ? `${words} ${category}` : null, () => find(words, category).then((answer) => {
    const wanted = answer.rows.find((r) => keyOf(r) === waiting.current);
    waiting.current = "";
    if (wanted) setPicked((before) => new Map(before).set(keyOf(wanted), wanted));
    return answer;
  }), onStop);
  // What somebody else excluded meanwhile is no longer to be chosen.
  const ticks = useMemo(() => [...picked].filter(([key]) => !there.has(key)), [picked, there]);
  const chosen = ticks.map(([, t]) => t);
  const some = chosen.length > 0 && chosen.length <= MOST;
  const looked = useAnswer(some ? `${plan.revision} ${plan.written} ${now.version} ${ticks.map(([key]) => key).sort().join(" ")}` : null, () => look(chosen), onStop);
  // Nobody presses before the orders are named, but where no plan can ever say it.
  const told = (looked.data && !looked.old) || looked.waits === "never";
  const { busy, fault, act } = useAct((e) => {
    const list = listThere(e);
    if (list) onThere(list);
    onStop(e);
  });

  const tick = (of: Tick[], on: boolean) =>
    setPicked((before) => {
      const next = new Map(before);
      for (const m of of) if (on) next.set(keyOf(m), m); else next.delete(keyOf(m));
      return next;
    });
  const rows: Tick[] = words || category ? (found.data?.rows ?? []) : now.alike;
  const free = rows.filter((r) => !there.has(keyOf(r)));
  const shown = new Set(rows.map(keyOf));
  const others = chosen.filter((t) => !shown.has(keyOf(t)));
  const total = found.data?.total ?? 0;
  const many = format.count(chosen.length, MATERIALS);

  const came = useRef<(what: Outcome) => void>(undefined);
  useEffect(() => () => came.current?.("left"), []); // after a press that saved it, nobody hears this
  useOffer("exclude", {
    tick: async (keys) => {
      const all: Tick[] = [];
      for (const key of keys) {
        const { code } = ofKey(key);
        const row = await find(code, "").then((answer) => answer.rows.find((r) => keyOf(r) === key), () => undefined);
        if (!row || there.has(key)) return false;
        all.push(row);
      }
      setByAi((before) => ({ ...before, keys }));
      setCategory("");
      setText(all.length === 1 ? all[0]!.code : "");
      tick(all, true);
      return true;
    },
    write: (words) => {
      if (why.trim() && why !== words) return false;
      setByAi((before) => ({ ...before, why: words }));
      setWhy(words);
      return true;
    },
    came: () => new Promise((tell) => { came.current = tell; }),
  });

  const save = () => {
    if (!why.trim()) {
      setMissing(FORM.whyMissing);
      box.current?.focus();
      return;
    }
    void act(() => helped(withAi, () => exclude(chosen, why.trim(), now.version, plan)), (next) => {
      came.current?.("done");
      onDone(next, FORM.done(called(chosen, format), chosen.length));
      onClose();
    });
  };
  const listed = (of: Tick[]) => (
    <ul className="nx-found">
      {of.map((r) => {
        const out = there.has(keyOf(r));
        return (
          <li key={keyOf(r)}>
            <Checkbox
              label={<><b>{r.code}</b> {r.name}, {r.uom}</>}
              hint={out ? FORM.already : r.orders === undefined ? undefined : FORM.waits(r.orders, format.count(r.orders ?? 0, ORDERS))}
              disabled={out}
              checked={!out && picked.has(keyOf(r))}
              onChange={(e) => tick([r], e.target.checked)}
            />
          </li>
        );
      })}
    </ul>
  );
  const answered = () => {
    if (!words && !category) return now.alike.length ? <Section title={FORM.alike(now.alike.length)} level={3}>{listed(rows)}</Section> : <p className="hd-note">{FORM.begin}</p>;
    if (found.error && !found.busy && found.error.code !== "stale") return <Failed title="The materials could not be searched" onRetry={found.again}>{found.error.message}</Failed>;
    if (!found.data) return <Loading rows={3} />;
    if (!rows.length) return <p>{FORM.nothing}</p>;
    return (
      <Section title={FORM.found(format.number(total))} level={3} end={free.length > 1 && <Button onClick={() => tick(free, true)}>{FORM.all(free.length)}</Button>} note={total > rows.length ? FORM.first(format.number(rows.length)) : undefined}>
        <div aria-busy={found.busy}>{listed(rows)}</div>
      </Section>
    );
  };
  return (
    <SidePanel title={LIST.add} sub={FORM.sub} onClose={onClose} panelKey={ADD}>
      <div className="nx-gap">
        <Field label={FORM.text}><TextInput value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /></Field>
        <Field label={FORM.category}>
          <Chooser form label={FORM.category} value={category} all={FORM.every} onChange={setCategory} options={now.categories.map((c) => ({ value: c, label: c }))} />
        </Field>
        {answered()}
        {others.length > 0 && <Section title={FORM.others(others.length)} level={3}>{listed(others)}</Section>}
        <form className="nx-form" onSubmit={(e) => { e.preventDefault(); if (some && told && !busy) save(); }}>
          <Field label={FORM.why} error={missing && !why.trim() ? missing : undefined}><TextInput ref={box} value={why} maxLength={WHY_MOST} onChange={(e) => setWhy(e.target.value)} autoComplete="off" /></Field>
          <Notice>{FORM.only}</Notice>
          {chosen.length > MOST && <Notice tone="warning">{FORM.tooMany(MOST)}</Notice>}
          {some && <div role="status">{looked.waits ? FORM.waitsFor[looked.waits] : looked.data && !looked.old ? <Effect codes={chosen} of={looked.data} /> : looked.busy ? "…" : looked.error ? <Failed title={EFFECT.failed} onRetry={looked.again}>{looked.error.message}</Failed> : ""}</div>}
          {fault && <Notice tone="danger">{fault}</Notice>}
          <Button variant="main" type="submit" busy={busy} disabled={!some || !told}>{FORM.save(many)}</Button>
        </form>
      </div>
    </SidePanel>
  );
}

/** So many stand there at first, of those that change. */
const FIRST = 20;
/** What becomes of the orders and of the materials when these are excluded. */
function Effect({ codes, of: { held, freed, moved } }: { codes: Tick[]; of: Look }) {
  const { format } = useHadi();
  const [every, setEvery] = useState(false);
  const n = codes.length;
  const what = called(codes, format);
  const state = (is: State) => <Status tone={STATE[is].tone}>{STATE[is].label}</Status>;
  const { columns: say } = EFFECT;
  return (
    <Section title={EFFECT.title} level={3} note={held || moved.length ? EFFECT.note : undefined}>
      <div className="nx-gap">
        {moved.length === 0 ? <p>{EFFECT.none}</p> : (
          <>
            <Notice tone="warning"><b>{EFFECT.moved(format.count(moved.length, ORDERS), moved.length, moved.filter((o) => o.after === "ready").length)}</b> {EFFECT.lack(what, n, moved.length)}</Notice>
            <table className="hd-table nx-states">
              <thead><tr>{Object.values(say).map((head) => <th key={head} scope="col">{head}</th>)}</tr></thead>
              <tbody>
                {(every ? moved : moved.slice(0, FIRST)).map((o) => (
                  <tr key={o.n}>
                    <th scope="row"><OrderName of={o} /></th>
                    <td>{format.dateShort(o.start)}</td>
                    <td>{state(o.before)}</td>
                    <td>{state(o.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!every && moved.length > FIRST && <p><Button onClick={() => setEvery(true)}>{EFFECT.every(moved.length)}</Button></p>}
          </>
        )}
        <ul className="nx-effect">
          {held > freed && <li>{EFFECT.others(format.count(held - freed, ORDERS), held - freed)}</li>}
          <li>{EFFECT.gone(what, n)}</li>
          <li>{EFFECT.back(n)}</li>
        </ul>
      </div>
    </Section>
  );
}

/** The kept views of a page (T088, R047): one button for all of them, on every page the same. What a view holds stands in kept.ts. */
import { Bookmark, House, Trash2 } from "lucide-react";
import { Button, Field, IconButton, Loading, Notice, Popover, Select, TextInput, useToast, type TableState } from "hadi-ui";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { ApiError } from "./api/call";
import { deleteView, keepView, noteViews, openWith, views as read, viewsKnown, type KeptState, type KeptView } from "./api/views";
import { openedWith, openTable, useAct, useStep, wasHere } from "./hooks";
import { addressOf, fitted, PAGES, same, stateOf, tableOf } from "./kept";
import { KEPT } from "./words/kept";

/** What was kept by the table itself, in this browser alone, before the server kept it. */
const inBrowser = (name: string) => `hadi.views.${name}`;
/** By the page, which tables had some, and what each was of. */
const BEFORE: Record<string, { name: string; at: Record<string, string> }[]> = {
  materials: [{ name: "materials", at: {} }, { name: "idle", at: { view: "idle" } }],
  plan: [{ name: "plan", at: {} }],
  orders: [{ name: "orders", at: {} }],
  shortages: [{ name: "shortages", at: {} }],
};
/** Once: they go to whoever is signed in, and out of the browser. One that does not arrive stays there for the next time. */
async function takeOver(page: string, there: KeptView[]): Promise<KeptView[]> {
  let now = there;
  for (const { name, at } of BEFORE[page] ?? []) {
    const box = inBrowser(name);
    const found = localStorage.getItem(box);
    if (!found) continue;
    localStorage.removeItem(box); // first, or two windows would both send them
    let all: { name: string; state: Partial<TableState> }[];
    try {
      const said: unknown = JSON.parse(found);
      all = Array.isArray(said) ? (said as typeof all).filter((v) => typeof v?.name === "string" && !!v.name.trim() && typeof v.state === "object" && !!v.state) : [];
    } catch {
      continue; // nobody could have read it before either
    }
    const left: typeof all = [];
    for (const v of all) {
      const { sort, order, filters, hidden, widths } = tableOf({ at, heads: {}, table: v.state as KeptState["table"] });
      const state: KeptState = { at, heads: {}, table: { sort, order, filters, hidden, widths: Object.fromEntries(Object.entries(widths).map(([id, w]) => [id, Math.round(w)])) } };
      const send = (as: string) => keepView(page, as, state, 0);
      const short = v.name.trim().slice(0, 60);
      try {
        now = await send(short).catch((e: ApiError) => (e.code === "changed" ? send(short.slice(0, 60 - KEPT.fromHere.length) + KEPT.fromHere) : Promise.reject(e)));
      } catch (e) {
        if (e instanceof ApiError && e.code === "offline") left.push(v);
      }
    }
    if (left.length) localStorage.setItem(box, JSON.stringify(left));
  }
  return now;
}
/** The views of a page, with those that were in this browser. */
const viewsOf = (page: string) => read(page).then((there) => takeOver(page, there));

/** The view that a page opens with. None too when the server does not say: the page opens all the same. */
export async function opensWith(page: string): Promise<KeptView | null> {
  const all = viewsKnown(page) ?? (await viewsOf(page).catch(() => []));
  return all.find((v) => v.opens) ?? null;
}
const TABLE_OF = (page: string, view: KeptView) => (page === "materials" && view.state.at.view === "idle" ? "idle" : page);
/** What the table and the button of the page find when they are drawn next. */
export const beginWith = (page: string, view: KeptView) => openTable({ name: TABLE_OF(page, view), id: view.id, table: tableOf(view.state) });

/**
 * Around a page: opened from the menu, it comes with the view the person chose for that. A link with choices in it is
 * opened as it says, Back finds what was there, and a filter that somebody took off here stays off.
 */
export function OpensWith({ page, children }: { page: string; children: ReactNode }) {
  const at = useLocation();
  const go = useNavigate();
  const [done, setDone] = useState("");
  const fresh = !at.search && at.state === null && !wasHere(at.key) && done !== at.key;
  const waits = fresh && viewsKnown(page)?.some((v) => v.opens) !== false;
  const open = useEffectEvent((view: KeptView | null) => {
    if (!view) return setDone(at.key);
    // The page is drawn when its address is the one of the view, and not a moment before.
    beginWith(page, view);
    const names = PAGES[page]!;
    const said = Object.entries(addressOf(names, view.state)).flatMap(([k, v]) => (v ? [[k, v]] : []));
    void go({ pathname: at.pathname, search: String(new URLSearchParams(said)) }, { replace: true, state: { opens: false } });
  });
  useEffect(() => {
    if (!waits) return;
    let gone = false;
    void opensWith(page).then((view) => !gone && open(view));
    return () => {
      gone = true;
    };
  }, [waits, page, at.key]);
  return waits ? <div className="nx-scroll"><Loading rows={12} /></div> : children;
}

interface Of {
  /** Its name on the server: “orders”, “report-late”. Empty: not known yet. */
  page: string;
  /** What a view holds of its address. */
  names?: readonly string[];
  view: { get: (name: string) => string; set: (change: Record<string, string | null>) => void };
  /** Left out: the page has no table that can be set up. `at`: what the view chooses in the address. */
  table?: { state: TableState; onState: (next: TableState, at: Record<string, string>) => void };
  /** Those of the table. `null`: not known, or not all of them are on this screen, so nothing is said of one that is gone. */
  columns?: { id: string; header: string }[] | null;
  /** Of the filters that are on: what the plan does not have, in words, such as “the supplier X”. */
  absent?: (string | false)[];
  onStop: (e: ApiError) => void;
}
export interface Kept {
  /** Stands in the bar of the table, after the filters. */
  button: ReactNode;
  /** All of them to choose from at once, where choosing one is the first thing to do. */
  pick: ReactNode;
  /** What of the view that is on is not there any more. Stands over the list. */
  notice: ReactNode;
}
const NO_COLUMNS: { id: string; header: string }[] = [];
export function useKept({ page, names = PAGES[page]!, view, table, columns = NO_COLUMNS, absent = [], onStop }: Of): Kept {
  const toast = useToast();
  const [there, setThere] = useState({ page, all: viewsKnown(page) });
  const all = (there.page === page ? there.all : viewsKnown(page)) ?? [];
  const show = (now: KeptView[]) => setThere({ page, all: now });
  const { fault, setFault, busy, act } = useAct((e) => {
    // Another window was faster: what stands there now is seen, and the person decides again.
    const { views } = e.body as { views?: KeptView[] };
    if (views) show(noteViews(page, views));
    onStop(e);
  });
  const [chosen, setChosen] = useStep(`view of ${page}`, openedWith);
  const first = useEffectEvent(() => { if (page) void viewsOf(page).then(show, () => undefined); });
  useEffect(() => first(), [page]);

  const empty = tableOf();
  const now = stateOf(names, view.get, table?.state ?? empty, columns);
  const on = all.find((v) => v.id === chosen);
  const { table: fits, gone } = on ? fitted(on.state, columns) : { table: now.table, gone: [] };
  const lacks = absent.filter((a) => a !== false && a !== "") as string[];
  const changed = !!on && !same({ ...on.state, table: fits }, now);

  const choose = (v: KeptView | null) => {
    setChosen(v?.id ?? null);
    table?.onState(tableOf(v?.state), v?.state.at ?? {});
    view.set(addressOf(names, v?.state));
    setFault("");
  };
  const save = (name: string, version: number, done?: () => void) =>
    act(() => keepView(page, name, now, version), (views) => {
      show(views);
      const said = name.trim().replace(/\s+/g, " "); // as the server keeps it
      setChosen(views.find((v) => v.name === said)?.id ?? null);
      toast(KEPT.kept(said));
      done?.();
    });
  const inside = {
    all, on, changed, busy, fault, choose, save,
    onRead: () => void act(() => viewsOf(page), show),
    onOpens: (v: KeptView | null) => void act(() => openWith(page, v), show),
    onDelete: (v: KeptView) => void act(() => deleteView(page, v), (views) => {
      show(views);
      if (on?.id === v.id) setChosen(null);
    }),
  };
  const popover = (says: string, quiet: boolean) => (
    <span className="nx-kept">
      <Popover label={KEPT.views} align="end" trigger={<Button variant={quiet ? "quiet" : undefined} icon={quiet ? <Bookmark /> : undefined} aria-label={quiet ? KEPT.button(on?.name ?? "") : undefined}><span className="nx-one">{says}</span></Button>}>
        {(close) => <Inside {...inside} onClose={close} />}
      </Popover>
    </span>
  );
  return {
    button: popover(on?.name ?? KEPT.views, true),
    pick: (
      <>
        {all.length > 0 && (
          <Select className="nx-pick" aria-label={KEPT.button("")} placeholder={KEPT.without} value={on ? String(on.id) : ""} onChange={(e) => choose(all.find((v) => String(v.id) === e.target.value) ?? null)} options={all.map((v) => ({ value: String(v.id), label: v.id === on?.id && changed ? `${v.name}, ${KEPT.changed}` : v.name }))} />
        )}
        {popover(KEPT.keep, false)}
      </>
    ),
    notice: on && (gone.length > 0 || lacks.length > 0) && (
      <Notice tone="warning" action={gone.length > 0 && !changed && <Button busy={busy} onClick={() => void save(on.name, on.version)}>{KEPT.withoutThem}</Button>}>
        {[gone.length > 0 && KEPT.gone(on.name, gone), lacks.length > 0 && KEPT.absent(on.name, lacks)].filter(Boolean).join(" ")}
      </Notice>
    ),
  };
}

interface InsideProps {
  all: KeptView[];
  on: KeptView | undefined;
  /** The page is not as the view that is on any more. */
  changed: boolean;
  busy: boolean;
  fault: string;
  choose: (v: KeptView | null) => void;
  /** `version` 0: a new one. `done`: it is kept. */
  save: (name: string, version: number, done?: () => void) => Promise<void>;
  onRead: () => void;
  onOpens: (v: KeptView | null) => void;
  onDelete: (v: KeptView) => void;
  onClose: () => void;
}
function Inside({ all, on, changed, busy, fault, choose, save, onRead, onOpens, onDelete, onClose }: InsideProps) {
  const [name, setName] = useState("");
  const [sure, setSure] = useState<number | null>(null);
  const readAgain = useEffectEvent(onRead);
  useEffect(() => readAgain(), []);
  const pick = (v: KeptView | null) => {
    choose(v);
    onClose();
  };
  return (
    <div className="nx-choose nx-views-kept">
      <p className="hd-note">{all.length ? KEPT.means : `${KEPT.none} ${KEPT.means}`}</p>
      {fault && <Notice tone="danger">{fault}</Notice>}
      {all.length > 0 && (
        <ul>
          {all.map((v) => sure === v.id ? (
            <li key={v.id}>
              <span className="hd-grow">{KEPT.sure(v.name)}</span>
              <Button variant="danger" busy={busy} onClick={() => { onDelete(v); setSure(null); }}>{KEPT.yes}</Button>
              <Button autoFocus onClick={() => setSure(null)}>{KEPT.no}</Button>
            </li>
          ) : (
            <li key={v.id}>
              <button type="button" className="hd-open hd-grow" aria-pressed={v.id === on?.id} onClick={() => pick(v)}>
                <span className="nx-two"><strong>{v.name}</strong>{(v.opens || v.id === on?.id) && <small className="hd-note">{[v.opens && KEPT.opens, v.id === on?.id && KEPT.on, v.id === on?.id && changed && KEPT.changed].filter(Boolean).join(", ")}</small>}</span>
              </button>
              <IconButton variant="quiet" icon={<House />} aria-pressed={v.opens} label={(v.opens ? KEPT.noMore : KEPT.open)(v.name)} onClick={() => onOpens(v.opens ? null : v)} />
              <IconButton variant="quiet" icon={<Trash2 />} label={KEPT.delete(v.name)} onClick={() => setSure(v.id)} />
            </li>
          ))}
        </ul>
      )}
      {on && changed && <Button variant="main" busy={busy} onClick={() => void save(on.name, on.version)}>{KEPT.keepChanges(on.name)}</Button>}
      {on && <Button onClick={() => pick(null)}>{KEPT.without}</Button>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void save(name, 0, () => setName(""));
        }}
      >
        <Field label={KEPT.name}><TextInput value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
        <Button type="submit" busy={busy} disabled={!name.trim()}>{KEPT.keep}</Button>
      </form>
    </div>
  );
}

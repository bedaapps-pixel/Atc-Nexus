/** What looks odd in the new files, before they are published. It warns and stops nobody (the owner, 25 December 2026). */
import { Badge, Button, Failed, Loading, Notice, Section, useHadi, type Column, type Format } from "hadi-ui";
import { useContext } from "react";
import { odd, sayRight, type OddRow } from "../api/odd";
import type { ApiError } from "../api/call";
import { OpenAsk } from "../ask";
import { useAct, useLoad, useTold } from "../hooks";
import { SmallTable } from "../parts";
import { DAYS, ORDERS, ROLE } from "../words";
import { askWhy, ODD, PERHAPS, PERHAPS_NOT, whatIsOdd } from "../words/odd";

const sides = (x: OddRow, format: Format): [was: string, now: string] => {
  const side = (v: OddRow["was"], uom: string) => (x.kind === "moved" ? format.date(String(v)) : typeof v === "number" ? `${format.number(v)} ${uom}`.trim() : v);
  return [side(x.was, x.wasUom), side(x.now, x.uom)];
};

/** `upload`: the files that wait. `of`: changes when they are held against another plan in use. */
export function Odd({ upload, of, onStop }: { upload: number; of: string; onStop: (e: ApiError) => void }) {
  const { format } = useHadi();
  const loaded = useLoad(`odd ${upload} ${of}`, () => odd(upload), onStop);
  const [data, told] = useTold(loaded);
  const { busy, fault, act } = useAct(onStop);
  const ask = useContext(OpenAsk);
  if (!data) return loaded.error && !loaded.busy ? <Section title={ODD.table}><Failed title={ODD.failed} onRetry={loaded.again}>{loaded.error.message}</Failed></Section> : <Section title={ODD.looking}><Loading rows={2} /></Section>;
  const { rows, total } = data;
  const say = { number: (n: number) => format.number(n), days: (n: number) => format.count(n, DAYS) };
  const right = (x: OddRow, yes: boolean) => void act(() => sayRight(upload, x.key, yes), told);
  const plain = { filterable: false, sortable: false };
  const columns: Column<OddRow>[] = [
    { id: "what", header: ODD.what, value: (x) => `${x.code} ${whatIsOdd(x, say)}`, cell: (x) => <span className="nx-two nx-words"><span>{x.code && <><b>{x.code}</b> </>}{whatIsOdd(x, say)}</span>{x.name && <span className="hd-note">{x.name}</span>}</span>, width: 284, ...plain },
    { id: "was", header: ODD.was, kind: "number", value: (x) => x.was, cell: (x) => (x.kind === "left" ? ODD.usually(sides(x, format)[0]) : sides(x, format)[0]), width: 112, ...plain },
    { id: "now", header: ODD.now, kind: "number", value: (x) => x.now, cell: (x) => <b>{x.kind === "left" ? ODD.left(sides(x, format)[1]) : sides(x, format)[1]}</b>, width: 112, ...plain },
    { id: "perhaps", header: ODD.perhaps, value: (x) => (x.perhaps ? PERHAPS[x.perhaps] : PERHAPS_NOT[x.kind]), cell: (x) => <span className="nx-words">{x.perhaps ? PERHAPS[x.perhaps] : PERHAPS_NOT[x.kind]}</span>, width: 196, ...plain },
    { id: "where", header: ODD.where, value: (x) => ROLE[x.file] ?? "", cell: (x) => <span className="nx-two"><span>{ROLE[x.file]}</span>{(x.row || x.kind === "left") && <span className="hd-note">{x.row ? ODD.row(x.row) : ODD.whole}</span>}</span>, width: 176, ...plain },
    { id: "orders", header: ODD.orders, kind: "number", value: (x) => x.orders, width: 106, ...plain },
    {
      id: "right",
      header: ODD.answer,
      value: (x) => x.right?.by ?? "",
      cell: (x) => (
        <span className="hd-row">
          {x.right ? <Badge tone="success">{ODD.isRight(x.right.by)}</Badge> : <Button busy={busy} onClick={() => right(x, true)}>{ODD.right}</Button>}
          {x.right ? <Button variant="quiet" busy={busy} onClick={() => right(x, false)}>{ODD.undo}</Button> : ask && <Button variant="quiet" onClick={() => ask.ask(askWhy(x, ...sides(x, format)))}>{ODD.ask}</Button>}
        </span>
      ),
      width: 256,
      ...plain,
    },
  ];
  return (
    <Section title={ODD.title(total - rows.filter((x) => x.right).length, total)} note={rows.length ? ODD.note : undefined}>
      {fault && <Notice tone="danger">{fault}</Notice>}
      {data.learning && <Notice>{ODD.learning(format.count(data.learning.left, ORDERS), data.learning)}</Notice>}
      {rows.length > 0 && <SmallTable label={ODD.table} columns={columns} rows={rows} rowKey={(x) => x.key} note={total > rows.length ? ODD.first(rows.length, total) : undefined} />}
    </Section>
  );
}

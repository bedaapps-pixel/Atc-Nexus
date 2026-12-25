import { MessagesSquare } from "lucide-react";
import { Section, useHadi } from "hadi-ui";
import { use, useState, type ReactNode } from "react";
import { talksAbout, type About } from "./api/ai";
import { OpenAsk, type FromPage } from "./ask";
import { whenOf } from "./days";
import { useLoad } from "./hooks";
import { AI } from "./words/ask";

/** So many stand there at once. The others come after a press. */
const FEW = 3;

/** In the panel of an order, a material or a supplier: what the person asked the assistant about it, and what was shared with them. Nothing when there is none. */
export function AskedAbout({ kind, id }: About) {
  const ask = use(OpenAsk);
  return ask && <Asked key={`${kind} ${id}`} of={{ kind, id }} ask={ask} />;
}

function Asked({ of, ask }: { of: About; ask: FromPage }) {
  const { format } = useHadi();
  const { data } = useLoad(`asked ${of.kind} ${of.id} ${ask.turn}`, () => talksAbout(of), ask.onStop);
  const [every, setEvery] = useState(false);
  const rows = [
    ...(data?.talks ?? []).map((x) => ({ ...x, open: () => ask.show({ talk: x.key }) })),
    ...(data?.shared ?? []).map((x) => ({ ...x, says: AI.from(x.by), open: () => ask.show({ answer: x.key }) })),
  ];
  if (!rows.length) return null;
  const line = (x: (typeof rows)[number]): ReactNode => (
    <li key={x.key}>
      <button type="button" onClick={x.open}>
        <MessagesSquare aria-hidden />
        <span><strong dir="auto">{x.title}</strong><span className="hd-note" dir="auto">{x.says}</span></span>
        <time className="hd-note" dateTime={x.at}>{whenOf(x.at, format)}</time>
      </button>
    </li>
  );
  return (
    <Section title={AI.before} level={3}>
      <ul className="nx-asked-about">{(every ? rows : rows.slice(0, FEW)).map(line)}</ul>
      {!every && rows.length > FEW && <button type="button" className="hd-link" onClick={() => setEvery(true)}>{AI.others(rows.length - FEW)}</button>}
    </Section>
  );
}

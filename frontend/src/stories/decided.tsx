import { DECIDE } from "../words/story";
import { Ways, type Of, type Told, type Way } from "./kit";

/** The last part of every story: five decisions at most, and what the next page goes on with. */
export function decided({ format }: Of, next: string, all: Way[], lit?: string[]): Told {
  const ways = all.filter((w) => w.n > 0).slice(0, 5);
  return {
    lit,
    title: DECIDE.title(ways.length),
    text: ways.length ? DECIDE.text : "",
    drawn: <>{ways.length > 0 && <Ways ways={ways} format={format} />}<p className="hd-note">{next}</p></>,
  };
}

import { DECIDE } from "../words/story";
import { Ways, type Told, type Way } from "./kit";

/** The last part of every story: five decisions at most, and what the next page goes on with. One that is not there, or of nothing, is left out. */
export function decided(next: string, all: (Way | false | undefined)[]): Told {
  const ways = all.filter((w) => !!w && w.n > 0).slice(0, 5) as Way[];
  return {
    title: DECIDE.title(ways.length),
    text: ways.length ? DECIDE.text : "",
    drawn: <>{ways.length > 0 && <Ways ways={ways} />}<p className="hd-note">{next}</p></>,
  };
}

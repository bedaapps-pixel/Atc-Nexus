import { fold } from "hadi-ui";

interface Named {
  code: string;
  name: string;
  category: string;
}
const every = (text: string, of: (m: Named) => string) => {
  const words = fold(text).split(/[\s/]+/).filter(Boolean);
  return (m: Named) => {
    const all = fold(of(m));
    return words.every((w) => all.includes(w));
  };
};

/** Every word is somewhere in the code, the name or the path of the category, in any order: "bushing 36" finds "Bushing, 36 kV". */
export const finder = (text: string) => every(text, (m) => `${m.code} ${m.name} ${m.category}`);

/** The same materials, those first whose own code or name holds every word: a part of a category can be in hundreds. */
export function nearest<T extends Named>(text: string, rows: T[]): T[] {
  const own = every(text, (m) => `${m.code} ${m.name}`);
  const found = rows.filter(finder(text));
  return [...found.filter(own), ...found.filter((r) => !own(r))];
}

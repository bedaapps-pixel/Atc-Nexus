import { fold } from "hadi-ui";

/** Every word is somewhere in the code or the name, in any order: "bushing 36" finds "Bushing, 36 kV". */
export function finder(text: string): (m: { code: string; name: string }) => boolean {
  const words = fold(text).split(/\s+/).filter(Boolean);
  return (m) => {
    const all = fold(`${m.code} ${m.name}`);
    return words.every((w) => all.includes(w));
  };
}

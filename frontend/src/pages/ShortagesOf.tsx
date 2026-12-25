import { Segmented } from "hadi-ui";
import { Chooser } from "../Chooser";
import { useView } from "../hooks";
import { partsOf } from "../several";
import { isOn } from "../switches";
import { NONE } from "../words";
import { VIEW } from "../words/plans";

/** The two views of Shortage Analysis. What is searched for, the category and the period go along; the rest belongs to one of them. */
export function ShortagesOf() {
  const { get, set } = useView();
  if (!isOn("plans")) return null;
  const only = { open: null };
  return (
    <Segmented
      label={VIEW.label}
      value={get("view") === "plans" ? "plans" : "now"}
      onChange={(v) => set(v === "plans" ? { ...only, view: v, group: null, sec: null, action: null } : { ...only, view: null, moved: null, plan: null })}
      options={[{ value: "now", label: VIEW.now }, { value: "plans", label: VIEW.plans }]}
    />
  );
}

/** A filter with what the plan has, each once. What the address asks for stands in it also when the plan does not have it: a filter that is on is seen. */
export function Among({ label, several, all, value, of, name = (v) => v, many, onChange }: { label: string; several: string; all: string; value: string; of: string[]; name?: (value: string) => string; /** How many materials it leaves. */ many: (value: string) => number; onChange: (value: string) => void }) {
  const each = [...new Set([...of, ...partsOf(value)])].sort((a, b) => Number(a === NONE) - Number(b === NONE) || a.localeCompare(b, undefined, { numeric: true }));
  return <Chooser label={label} several={several} all={all} value={value} onChange={(v) => onChange(v)} options={each.map((v) => ({ value: v, label: name(v), count: many(v) }))} />;
}

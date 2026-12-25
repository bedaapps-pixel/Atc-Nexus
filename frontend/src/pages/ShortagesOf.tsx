import { Segmented } from "hadi-ui";
import { useView } from "../hooks";
import { isOn } from "../switches";
import { VIEW } from "../words/plans";

/** The two views of Shortage Analysis. What is searched for, the category and the period go along; the rest belongs to one of them. */
export function ShortagesOf() {
  const { get, set } = useView();
  if (!isOn("plans")) return null;
  const only = { open: null, part: null };
  return (
    <Segmented
      label={VIEW.label}
      value={get("view") === "plans" ? "plans" : "now"}
      onChange={(v) => set(v === "plans" ? { ...only, view: v, group: null, sec: null, action: null } : { ...only, view: null, moved: null, plan: null })}
      options={[{ value: "now", label: VIEW.now }, { value: "plans", label: VIEW.plans }]}
    />
  );
}

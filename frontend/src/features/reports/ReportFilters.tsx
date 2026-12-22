import { MultiSelect } from "@/components/ui/multi-select";
import { ACTION_LABEL, READINESS } from "@/features/datacenter/api";
import { type Facets, MATERIAL_FLAGS, ORIGINS, withNone } from "@/features/planning/api";
import { FilterBar, RangePicker, SearchBox, Toggle } from "@/features/planning/parts";
import type { Report, ReportConfig } from "./api";

type Options = (string | { value: string; label: string })[];

const TOGGLES: Record<string, string> = { excluded: "Show excluded", awaiting: "Awaiting delivery", one_blocker: "One blocker only", overlap: "Overlap to review" };
const SEARCH_HINT: Record<string, string> = { orders: "Order or product", lines: "Material, supplier, PO or order", materials: "Material, order or PO" };

function choices(key: string, report: Report, f: Facets | undefined): { label: string; options: Options } | null {
  switch (key) {
    case "category": return { label: "Category", options: f?.categories ?? [] };
    case "uom": return { label: "Unit", options: f?.uoms ?? [] };
    case "flag": return { label: "Condition", options: MATERIAL_FLAGS };
    // On follow-up lines `group` is one material chosen on that screen, not a product group.
    case "group": return report.noun === "lines" ? null : { label: "Product group", options: withNone(f?.groups) };
    case "sec": return { label: "SEC Item", options: withNone(f?.sec_items) };
    case "state": return { label: "State", options: f?.states ?? [] };
    case "status": return { label: "Readiness", options: READINESS.map((r) => ({ value: r.key, label: r.label })) };
    case "cause": return { label: "Data issue cause", options: f?.causes ?? [] };
    case "action": return { label: "Action", options: Object.entries(ACTION_LABEL).map(([value, label]) => ({ value, label })) };
    case "supplier": return { label: "Supplier", options: ["Unassigned", ...(f?.suppliers ?? [])] };
    case "origin": return { label: "Origin", options: ORIGINS };
    default: return null;
  }
}

/** The filters this report accepts; the same ones as on the matching screen. */
export function ReportFilters({ report, config, facets, onChange }: { report: Report; config: ReportConfig; facets?: Facets; onChange: (next: Partial<ReportConfig>) => void }) {
  const set = (key: string, values: string[]) => {
    const { [key]: _, ...rest } = config.filters;
    onChange({ filters: values.length ? { ...rest, [key]: values } : rest });
  };
  const setPeriod = (changes: Record<string, string | string[] | null>) => onChange({
    period: {
      first: Number(changes.first ?? config.period.first),
      last: Number(changes.last ?? config.period.last),
      granularity: (changes.granularity as ReportConfig["period"]["granularity"]) ?? config.period.granularity,
    },
  });
  return (
    <FilterBar
      used={Object.keys(config.filters).filter((k) => k !== "search").length}
      active={Object.keys(config.filters).length > 0}
      onClear={() => onChange({ filters: {} })}
      more={
        <>
          {report.filters.includes("material") && <SearchBox label="Material code" placeholder="Exact material code" value={config.filters.material?.[0] ?? ""} onChange={(v) => set("material", v ? [v] : [])} />}
          {report.filters.map((key) => {
            const value = config.filters[key] ?? [];
            if (key in TOGGLES) return <Toggle key={key} label={TOGGLES[key]!} on={value[0] === "1"} onChange={(on) => set(key, on ? ["1"] : [])} />;
            const c = choices(key, report, facets);
            return c && <MultiSelect key={key} label={c.label} options={c.options} value={value} onChange={(v) => set(key, v)} />;
          })}
        </>
      }
    >
      {report.filters.includes("search") && <SearchBox label="Search" placeholder={SEARCH_HINT[report.noun] ?? "Search"} value={config.filters.search?.[0] ?? ""} onChange={(v) => set("search", v ? [v] : [])} />}
      {report.months && <RangePicker range={config.period} filters={{ set: setPeriod }} granularity={report.by_period} />}
    </FilterBar>
  );
}

export interface StatOption {
  key: string;
  label: string;
  /** Undefined while it is not known yet. */
  count: number | undefined;
  icon?: React.ReactNode;
  /** What it counts. */
  hint?: string;
}

interface StatFilterProps {
  label: string;
  /** Shows the label in front, for a second row that splits one count of the first. */
  lead?: boolean;
  options: StatOption[];
  isOn: (key: string) => boolean;
  onToggle: (key: string) => void;
}

/** Counts that filter the list below them. */
export function StatFilter({ label, lead, options, isOn, onToggle }: StatFilterProps) {
  return (
    <div role="group" aria-label={label} className="hd-tabs shrink-0 md:px-3">
      {lead && <span aria-hidden className="cursor-default font-medium text-text hover:bg-transparent">{label}</span>}
      {options.map((o) => {
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={isOn(o.key)}
            title={o.hint}
            onClick={() => onToggle(o.key)}
          >
            {o.icon}
            <b className="num">{o.count?.toLocaleString("en-US") ?? "—"}</b> {o.label}
          </button>
        );
      })}
    </div>
  );
}

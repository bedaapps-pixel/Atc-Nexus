import { useNavigate } from "react-router";
import { to } from "../addresses";
import { Views } from "../parts";
import { LIST } from "../words/settings";
import { TITLE as RULES } from "../words/rules";

/** The views of Settings. Each is an address of its own: the rules are there before the first plan too. */
const TABS = [
  { value: "excluded", label: LIST.title, href: to.settings() },
  { value: "rules", label: RULES, href: to.rules() },
];
/** `excluded`: how many there are; null while that is read. */
export function SettingsTabs({ value, excluded }: { value: "excluded" | "rules"; excluded?: number | null }) {
  const go = useNavigate();
  return (
    <Views
      label="What is set here"
      value={value}
      onChange={(next) => void go(TABS.find((t) => t.value === next)!.href)}
      tabs={TABS.map(({ value: of, label }) => ({ value: of, label, count: of === "excluded" ? excluded : undefined }))}
    />
  );
}

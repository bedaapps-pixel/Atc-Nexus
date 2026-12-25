import { isOpen, to } from "../addresses";
import { faults } from "../api/faults";
import { may, type User } from "../api/session";
import { useLoad } from "../hooks";
import { Ways } from "../parts";
import { ACTIVITY } from "../words/activity";
import { FAULTS } from "../words/faults";
import { LIST } from "../words/settings";
import { TITLE as RULES } from "../words/rules";

export interface SettingsTabsProps {
  value: "excluded" | "rules" | "activity" | "errors";
  user: User;
  /** How many there are; null while that is read. */
  excluded?: number | null;
  /** How many nobody looked at yet. Left out: it is asked for here. */
  errors?: number;
}
/** The views of Settings. Each is an address of its own: all but the list of materials are there before the first plan too. */
export function SettingsTabs({ value, user, excluded, errors }: SettingsTabsProps) {
  const sees = may(user, "activity") && isOpen(to.activity());
  // Not known: the tab stands there without a number, and its page says why.
  const { data } = useLoad(sees && errors === undefined && value !== "errors" ? "faults" : null, faults, () => undefined);
  const fresh = errors ?? data?.new;
  return (
    <Ways
      label="What is set here"
      value={value}
      tabs={[
        ...(sees ? [{ value: "activity", label: ACTIVITY.title, href: to.activity() }, { value: "errors", label: FAULTS.title, href: to.faults(), count: fresh || undefined }] : []),
        { value: "excluded", label: LIST.title, href: to.settings(), count: excluded },
        { value: "rules", label: RULES, href: to.rules() },
      ]}
    />
  );
}

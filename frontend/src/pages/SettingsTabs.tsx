import { isOpen, to } from "../addresses";
import { faults } from "../api/faults";
import { may, type User } from "../api/session";
import { useLoad } from "../hooks";
import { Ways } from "../parts";
import { ACTIVITY } from "../words/activity";
import { AI_SETTINGS } from "../words/ai";
import { FAULTS } from "../words/faults";
import { LIST } from "../words/settings";
import { ACCOUNTS, TABLE } from "../words/team";
import { TITLE as RULES } from "../words/rules";

export interface SettingsTabsProps {
  value: "accounts" | "rights" | "assistant" | "excluded" | "rules" | "activity" | "errors";
  user: User;
  /** How many accounts are not closed, where the page knows it. */
  accounts?: number;
  /** How many there are; null while that is read. */
  excluded?: number | null;
  /** How many nobody looked at yet. Left out: it is asked for here. */
  errors?: number;
}
/** The views of Settings. Each is an address of its own: all but the list of materials are there before the first plan too. */
export function SettingsTabs({ value, user, accounts, excluded, errors }: SettingsTabsProps) {
  const gives = may(user, "accounts") && isOpen(to.accounts());
  const sees = may(user, "activity") && isOpen(to.activity());
  // Not known: the tab stands there without a number, and its page says why.
  const { data } = useLoad(sees && errors === undefined && value !== "errors" ? "faults" : null, faults, () => undefined);
  const fresh = errors ?? data?.new;
  return (
    <Ways
      label="What is set here"
      value={value}
      tabs={[
        ...(gives ? [{ value: "accounts", label: ACCOUNTS.title, href: to.accounts(), count: accounts }, { value: "rights", label: TABLE.title, href: to.rights() }] : []),
        ...(may(user, "accounts") && isOpen(to.assistant()) ? [{ value: "assistant", label: AI_SETTINGS.title, href: to.assistant() }] : []),
        ...(sees ? [{ value: "activity", label: ACTIVITY.title, href: to.activity() }, { value: "errors", label: FAULTS.title, href: to.faults(), count: fresh || undefined }] : []),
        { value: "excluded", label: LIST.title, href: to.settings(), count: excluded },
        { value: "rules", label: RULES, href: to.rules() },
      ]}
    />
  );
}

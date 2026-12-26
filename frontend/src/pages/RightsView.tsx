import { Failed, Loading, PageBar, Status, useMedia, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { notClosed } from "../account";
import { accounts, type RightRow, type Role } from "../api/accounts";
import type { ApiError } from "../api/call";
import type { User } from "../api/session";
import { useLoad } from "../hooks";
import { SmallTable } from "../parts";
import { HAS, RIGHT_ROWS, RIGHTS, ROLES, TABLE } from "../words/team";
import { SettingsTabs } from "./SettingsTabs";

/** Who may do what, to read: the table that the server goes by (R053). A right is given in the panel of the account. */
export function RightsView({ user, onStop }: { user: User; onStop: (e: ApiError) => void }) {
  const phone = useMedia("(max-width: 640px)");
  const { data, error, busy, again } = useLoad("accounts", accounts, onStop);
  const own = { sortable: false, filterable: false };
  const columns: Column<RightRow>[] = [
    { id: "right", header: TABLE.may, value: (r) => RIGHTS[r.right].label, cell: (r) => <span className="nx-two"><strong>{RIGHTS[r.right].label}</strong><small className="hd-note">{RIGHTS[r.right].means}</small></span>, width: 320, ...own },
    ...(Object.entries(ROLES) as [Role, string][]).map(([role, header]) => ({ id: role, header, value: (r: RightRow) => HAS[r[role]].label, cell: (r: RightRow) => <Status tone={HAS[r[role]].tone}>{HAS[r[role]].label}</Status>, width: 160, ...own })),
  ];
  return (
    <DataPage
      title={TABLE.title}
      strip={<PageBar label={`${TABLE.title}: views`} views={<SettingsTabs value="rights" user={user} accounts={notClosed(data)} />} />}
      table={
        <div className="nx-scroll nx-rights" role="region" aria-label={TABLE.title} tabIndex={0}>
          <p>{TABLE.says}</p>
          {error && !busy ? <Failed title={TABLE.failed} onRetry={again}>{error.message}</Failed> : data ? <SmallTable label={TABLE.title} columns={columns} rows={data.rights} rowKey={(r) => r.right} noun={RIGHT_ROWS} phone={phone ? "cards" : undefined} /> : <Loading rows={12} />}
        </div>
      }
    />
  );
}

import { Button, Empty, PageBar, Person, SearchInput, Status, useHadi, useMedia, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { inWords, notClosed } from "../account";
import { accounts, photoOf, type Account, type Accounts } from "../api/accounts";
import type { ApiError } from "../api/call";
import type { User } from "../api/session";
import { useAnswer, useList, useView } from "../hooks";
import { moment } from "../moment";
import { SidePanel, withSteps } from "../Panel";
import { Bar, List } from "../parts";
import { wordsOf } from "../search";
import { shown } from "../table";
import { NO_FILTERS } from "../words";
import { ACCOUNT_ROWS, ACCOUNTS, PANEL, ROLES, STATE } from "../words/team";
import { AccountPanel, NewAccount } from "./AccountPanel";
import { SettingsTabs } from "./SettingsTabs";

/** `open` in the address: the form for another one. */
const NEW = "new";

/** The accounts (T119): who has one, with which role and rights. A Super Admin makes and changes them here, and nobody else sees the page. */
export function AccountsView({ user, onStop, onSelf }: { user: User; onStop: (e: ApiError) => void; /** One's own account was changed here: the frame asks again who is signed in. */ onSelf: () => void }) {
  const { format } = useHadi();
  const view = useView();
  const phone = useMedia("(max-width: 640px)");
  const small = useMedia("(max-width: 900px)");
  const table = useList("accounts", 0);
  const answer = useAnswer("accounts", accounts, onStop);
  /** What a change of this window was answered with: newer than the reading before it, until the next one is there. */
  const [told, setTold] = useState<{ of: Accounts | null; rows: Account[] }>({ of: null, rows: [] });
  const newer = told.rows.filter((t) => told.of === answer.data || !answer.data?.accounts.some((a) => a.id === t.id && a.version >= t.version));
  const all = [...(answer.data?.accounts ?? []).filter((a) => !newer.some((t) => t.id === a.id)), ...newer];
  const order = new Map(answer.data?.accounts.map((a, i) => [a.id, i]));
  all.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  const data = answer.data && { ...answer.data, accounts: all };

  const text = view.get("q");
  const fits = wordsOf(text);
  const rows = all.filter((a) => fits(a.fullName, a.name, a.position, a.department, a.email));
  const { open } = view;
  const one = all.find((a) => String(a.id) === open);
  const tell = (now: Account) => {
    setTold(({ of, rows: before }) => ({ of: answer.data, rows: [...(of === answer.data ? before : []).filter((a) => a.id !== now.id), now] }));
    answer.again();
    if (now.id === user.id) onSelf();
  };
  const filters = <SearchInput label="Search the accounts" placeholder={ACCOUNTS.search} value={view.typed} onChange={view.type} />;
  const columns = columnsOf(format, !!open && !small);
  const panel = { table: data?.rights ?? [], onStop, onTold: tell, onClose: view.close };
  return (
    <DataPage
      title={ACCOUNTS.title}
      strip={<PageBar label={`${ACCOUNTS.title}: views and filters`} views={<SettingsTabs value="accounts" user={user} accounts={notClosed(data)} />} filters={small ? filters : undefined} on={text ? 1 : 0} />}
      table={
        <div className="nx-cards">
          <List
            list={table}
            answer={answer}
            failed={ACCOUNTS.failed}
            mayPublish={false}
            label={ACCOUNTS.title}
            toolbar={<><Bar>{filters}</Bar><Button variant="main" icon={<UserPlus />} onClick={() => view.show(NEW)}>{ACCOUNTS.add}</Button></>}
            columns={columns}
            rows={rows}
            rowKey={(a) => String(a.id)}
            noun={ACCOUNT_ROWS}
            onOpen={(a) => view.show(String(a.id))}
            openKey={open}
            means={(column) => (column === ACCOUNTS.columns.state ? { title: column, counts: ACCOUNTS.stateMeans, source: "Kept by Nexus" } : null)}
            plain={phone}
            phone="cards"
            empty={<Empty title={ACCOUNTS.noneFits} action={<Button onClick={() => view.set({ q: null })}>{NO_FILTERS}</Button>} />}
            note={ACCOUNTS.foot}
          />
        </div>
      }
      panel={withSteps(
        !open || !data ? undefined : open === NEW ? (
          <NewAccount {...panel} onOpen={(id) => view.show(String(id))} />
        ) : one ? (
          <AccountPanel key={one.id} account={one} self={one.id === user.id} {...panel} />
        ) : (
          <SidePanel title={PANEL.gone} onClose={view.close} panelKey={open}><p>{PANEL.goneMeans}</p></SidePanel>
        ),
        open,
        () => shown(rows, columns, table.state).rows.map((a) => String(a.id)),
        (id) => view.show(id),
      )}
    />
  );
}

/** Beside an open panel only what one looks for a person by. */
function columnsOf(format: Format, beside: boolean): Column<Account>[] {
  const own = { filterable: false };
  const { columns: say } = ACCOUNTS;
  const every: (Column<Account> & { always?: boolean })[] = [
    { id: "person", header: say.person, value: (a) => a.fullName, cell: (a) => <Person name={a.fullName} picture={photoOf(a)} note={a.name} />, width: 218, pinned: true, always: true, ...own },
    { id: "role", header: say.role, value: (a) => ROLES[a.role], cell: (a) => <strong>{ROLES[a.role]}</strong>, width: 125, always: true },
    { id: "given", header: say.given, value: (a) => inWords(a.given) || ACCOUNTS.none, width: 200, ...own },
    { id: "department", header: say.department, value: (a) => a.department || null, cell: (a) => (a.department || a.position ? <span className="nx-two"><span>{a.department || a.position}</span>{a.department && a.position && <small className="hd-note">{a.position}</small>}</span> : "—"), width: 150 },
    { id: "lastSignIn", header: say.lastSignIn, value: (a) => a.lastSignIn, cell: (a) => (a.lastSignIn ? moment(format, a.lastSignIn) : ACCOUNTS.never), width: 165, always: true, ...own },
    { id: "tasks", header: say.tasks, kind: "number", value: (a) => a.openTasks, width: 95, ...own },
    { id: "state", header: say.state, value: (a) => STATE[a.state].label, cell: (a) => <Status tone={STATE[a.state].tone}>{STATE[a.state].label}</Status>, width: 215, always: true },
  ];
  return every.flatMap(({ always, ...c }) => (always || !beside ? [c] : []));
}

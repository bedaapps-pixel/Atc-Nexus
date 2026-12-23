import { Boxes, CircleUserRound, Database, KeyRound, LogOut, Moon, Search, Sun, SunMoon } from "lucide-react";
import { AppShell, Button, CommandPalette, Failed, HadiProvider, IconButton, Loading, Menu, StopPage, ToastProvider, useMedia, useStored, useToast, type Command, type Theme } from "hadi-ui";
import { SignInPage } from "hadi-ui/templates";
import { Component, useEffect, useEffectEvent, useRef, useState, type AnchorHTMLAttributes, type ReactNode } from "react";
import { Link as RouterLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { ApiError, get, keyOf, materials, me, signIn, signOut, type Data, type User } from "./api";
import { useAct, useLoad, useWhileSeen } from "./hooks";
import { look } from "./look";
import { finder } from "./search";
import { DataView, type Draft } from "./pages/DataView";
import { MaterialsView } from "./pages/MaterialsView";
import { PasswordForm } from "./pages/PasswordForm";

const Link = ({ href, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <RouterLink to={href} {...p} />;
const Mark = () => <img src="/mark.svg" alt="Nexus" width={32} height={32} />;

export function App() {
  const [theme, setTheme] = useStored<Theme>("nexus.theme", "system");
  return (
    <HadiProvider fullPage locale="en-GB" density="compact" theme={theme} look={look} link={Link}>
      <Fence>
        <ToastProvider>
          <Door theme={theme} onTheme={setTheme} />
        </ToastProvider>
      </Fence>
    </HadiProvider>
  );
}

/** A fault in a page says so, in place of an empty screen. */
class Fence extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <StopPage kind="failed" actions={<Button variant="main" onClick={() => location.assign("/")}>Open Nexus again</Button>}>
        Your plan and your files are safe.
      </StopPage>
    );
  }
}

type Person = User | null | undefined;

function Door({ theme, onTheme }: { theme: Theme; onTheme: (t: Theme) => void }) {
  const [user, setUser] = useState<Person>(undefined);
  const [why, setWhy] = useState("");
  const { busy, fault, act } = useAct();
  const ask = useEffectEvent(() => void act(me, setUser));
  useEffect(() => ask(), []);

  if (user === undefined)
    return fault ? (
      <div className="nx-scroll"><Failed title="Nexus did not open" onRetry={() => void act(me, setUser)}>{fault}</Failed></div>
    ) : (
      <Loading label="Nexus opens" />
    );
  if (user === null)
    return (
      <SignInPage
        brand={<Mark />}
        title="Nexus"
        sub="What runs short, when, and what to do"
        busy={busy}
        error={fault || why}
        onSignIn={(name, password) => void act(() => signIn(name, password), setUser)}
      />
    );
  if (user.mustChange) return <PasswordForm first brand={<Mark />} onDone={setUser} />;
  return <Frame user={user} theme={theme} onTheme={onTheme} onUser={(u) => { setUser(u); setWhy(""); }} onOut={() => { setUser(null); setWhy("You were signed out. A sign-in lasts eight hours, and ends when the password or the account is changed. Sign in again to go on. Files that were chosen and not sent have to be chosen once more."); }} />;
}

const PAGES = [
  { href: "/materials", label: "Materials", icon: <Boxes /> },
  { href: "/data", label: "Data", icon: <Database /> },
];

interface FrameProps {
  user: User;
  theme: Theme;
  onTheme: (t: Theme) => void;
  onUser: (u: Person) => void;
  /** The server does not know this person any more. */
  onOut: () => void;
}
function Frame({ user, theme, onTheme, onUser, onOut }: FrameProps) {
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const toast = useToast();
  const [searching, setSearching] = useState(false);
  const small = useMedia("(max-width: 1023px)");
  const [password, setPassword] = useState(false);
  const [draft, setDraft] = useState<Draft>({ files: [] });

  const whoIsIt = (e: ApiError) => {
    if (e.code === "sign_in" || e.code === "new_password") me().then((u) => (u ? onUser(u) : onOut()), () => undefined);
  };
  const plan = useLoad("data", () => get<Data>("/api/data"), whoIsIt);
  const { again } = plan;
  /** What every page does with an answer that says: not you, or not this plan any more. */
  const stop = (e: ApiError) => (e.code === "stale" ? again() : whoIsIt(e));
  const { revision, defaultMonths, upload, today } = plan.data ?? {};

  // Someone else published, or this page was left open over the night: read the plan in use again (p5).
  const silent = useRef(false);
  useWhileSeen(() => {
    get<{ revision: number; today: string }>("/api/revision").then(
      (r) => {
        if (silent.current) toast("Nexus answers again.");
        silent.current = false;
        if (revision !== undefined && (r.revision !== revision || r.today !== today)) again();
      },
      (e: unknown) => {
        if (!(e instanceof ApiError)) return;
        if (e.code === "offline" && !silent.current) {
          silent.current = true;
          toast("Nexus does not answer. What you see stays, and may be old.");
        }
        stop(e);
      },
    );
  }, 60_000);
  // Whichever page found it first, the person hears that the plan is another one, unless they changed it here.
  const shown = useRef(revision);
  useEffect(() => {
    if (shown.current !== undefined && revision !== undefined && revision > shown.current) toast("Somebody changed the plan in use. You see the new one.");
    if (revision !== undefined && revision > (shown.current ?? -1)) shown.current = revision;
  }, [revision, toast]);

  // An upload is followed from here, so that whoever went on to another page hears of its end.
  // A reading that is still on its way is let in: asking again would throw it away, and with a slow server for ever.
  const working = upload?.state === "waiting" || upload?.state === "working";
  useWhileSeen(() => { if (!plan.busy) again(); }, working ? 1500 : upload?.state === "ready" ? 30_000 : null);
  const before = useRef(upload);
  const worked = useRef(upload?.state === "ready" ? upload.id : null);
  useEffect(() => {
    const old = before.current;
    before.current = upload;
    if (!old || !user.mayPublish) return;
    if (upload && upload.id !== old.id && upload.uploadedBy !== user.fullName) toast(`${upload.uploadedBy} uploaded other files. They took the place of the ones before.`);
    const again = upload?.id === worked.current; // only compared once more, since the plan in use changed
    if (upload?.state === "ready") worked.current = upload.id;
    if (upload?.state === "ready" && old.state !== "ready" && !again && !pathname.startsWith("/data")) toast("The new files are worked out. See them on the page Data, then publish.");
    if (upload?.state === "refused" && old.state !== "refused" && !pathname.startsWith("/data")) toast("The new files were not taken. The page Data says why.");
    if (!upload && old.state === "ready" && old.until && new Date(old.until) <= new Date()) toast("The upload waited an hour and was dropped. Upload the files again.");
  }, [upload, user, pathname, toast]);

  const items = PAGES.map((p) => ({ ...p, current: pathname.startsWith(p.href), count: p.href === "/data" && upload?.state === "ready" && user.mayPublish ? 1 : undefined }));
  const title = items.find((i) => i.current)?.label ?? "Nexus";
  useEffect(() => {
    document.title = title === "Nexus" ? title : `${title} · Nexus`;
  }, [title]);

  const find = async (text: string): Promise<Command[]> => {
    if (!revision || !defaultMonths) return [];
    const { rows } = await materials(revision, defaultMonths).catch((e: ApiError) => ({ rows: e.message }));
    if (typeof rows === "string") return [{ id: "fault", label: `The materials could not be searched. ${rows}`, group: "Materials", run: () => undefined }];
    const found = rows.filter(finder(text)).slice(0, 20);
    const months = pathname.startsWith("/materials") && new URLSearchParams(search).get("months");
    return found.map((r) => ({
      id: `m${r.n}`,
      // One code in two units is two materials.
      label: `${r.code}  ${r.name}${found.some((o) => o !== r && o.code === r.code) ? `, in ${r.uom}` : ""}`,
      group: "Materials",
      run: () => void go(`/materials?view=all${months ? `&months=${months}` : ""}&open=${encodeURIComponent(keyOf(r))}`),
    }));
  };

  const themes: { value: Theme; label: string; icon: ReactNode }[] = [
    { value: "light", label: "Light", icon: <Sun /> },
    { value: "dark", label: "Dark", icon: <Moon /> },
    { value: "system", label: "As the computer", icon: <SunMoon /> },
  ];
  return (
    <AppShell
      brand={<span className="hd-row"><Mark /> <strong>Nexus</strong></span>}
      mark={<Mark />}
      title={title}
      items={items}
      // On a desk the search is Ctrl and K, and the page keeps the height of a top bar (the owner’s wish).
      onSearch={small ? () => setSearching(true) : undefined}
      foot={
        <Menu
          trigger={<IconButton label={`Account of ${user.fullName}`} icon={<CircleUserRound />} />}
          items={[
            ...themes.map((t) => ({ label: t.label, icon: t.icon, keys: theme === t.value ? "✓" : undefined, onSelect: () => onTheme(t.value) })),
            "line",
            { label: "Search", icon: <Search />, keys: small ? undefined : "Ctrl K", onSelect: () => setSearching(true) },
            { label: "Change my password", icon: <KeyRound />, onSelect: () => setPassword(true) },
            { label: "Sign out", icon: <LogOut />, onSelect: () => void signOut().then(onUser, (e: Error) => toast(e.message)) },
          ]}
        />
      }
    >
      <CommandPalette
        open={searching}
        onOpen={setSearching}
        commands={PAGES.map((p) => ({ id: p.href, label: p.label, icon: p.icon, group: "Pages", run: () => void go(p.href) }))}
        find={find}
      />
      {password && <PasswordForm onClose={() => setPassword(false)} onDone={(u) => { onUser(u); setPassword(false); toast("Your password is changed."); }} />}
      {plan.data ? (
        <Routes>
          <Route path="/" element={<Navigate to="/materials" replace />} />
          <Route path="/materials" element={<MaterialsView plan={plan.data} mayPublish={user.mayPublish} onStop={stop} />} />
          <Route path="/data" element={<DataView plan={plan.data} user={user} onStop={stop} onChange={again} onMine={(r) => (shown.current = r)} draft={draft} onDraft={setDraft} />} />
          <Route path="*" element={<StopPage kind="missing" actions={<Button variant="main" onClick={() => void go("/materials")}>Open the materials</Button>} />} />
        </Routes>
      ) : plan.error && !plan.busy ? (
        <div className="nx-scroll"><Failed title="The plan could not be read" onRetry={again}>{plan.error.message}</Failed></div>
      ) : (
        <div className="nx-scroll"><Loading rows={12} /></div>
      )}
    </AppShell>
  );
}

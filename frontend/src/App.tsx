import { Boxes, CircleUserRound, Database, KeyRound, LogOut, Moon, Sun, SunMoon } from "lucide-react";
import { AppShell, Button, CommandPalette, Failed, HadiProvider, IconButton, Loading, Menu, StopPage, ToastProvider, useMedia, useToast, type Command, type Theme } from "hadi-ui";
import { SignInPage } from "hadi-ui/templates";
import { Component, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from "react";
import { Link as RouterLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { ApiError, get, me, signIn, signOut, type Data, type Materials, type User } from "./api";
import { useLoad, useWhileSeen } from "./hooks";
import { look } from "./look";
import { finder } from "./search";
import { DataView } from "./pages/DataView";
import { MaterialsView } from "./pages/MaterialsView";
import { PasswordForm } from "./pages/PasswordForm";

const Link = ({ href, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <RouterLink to={href} {...p} />;
const Mark = () => <img src="/mark.svg" alt="Nexus" width={32} height={32} />;

const readTheme = (): Theme => {
  const t = localStorage.getItem("nexus.theme");
  return t === "light" || t === "dark" ? t : "system";
};

export function App() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const choose = (t: Theme) => {
    localStorage.setItem("nexus.theme", t);
    setTheme(t);
  };
  return (
    <HadiProvider fullPage locale="en-GB" density="compact" theme={theme} look={look} link={Link}>
      <Fence>
        <ToastProvider>
          <Door theme={theme} onTheme={choose} />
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
  const [fault, setFault] = useState("");
  const [busy, setBusy] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    me().then(setUser, (e: Error) => setFault(e.message));
  }, [turn]);

  if (user === undefined)
    return fault ? (
      <Failed title="Nexus did not open" onRetry={() => { setFault(""); setTurn((t) => t + 1); }}>{fault}</Failed>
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
        error={fault}
        onSignIn={(name, password) => {
          setBusy(true);
          setFault("");
          signIn(name, password).then(setUser, (e: Error) => setFault(e.message)).finally(() => setBusy(false));
        }}
      />
    );
  if (user.mustChange) return <PasswordForm first onDone={setUser} />;
  return <Frame user={user} theme={theme} onTheme={onTheme} onUser={setUser} />;
}

const PAGES = [
  { href: "/materials", label: "Materials", icon: <Boxes /> },
  { href: "/data", label: "Data", icon: <Database /> },
];

function Frame({ user, theme, onTheme, onUser }: { user: User; theme: Theme; onTheme: (t: Theme) => void; onUser: (u: Person) => void }) {
  const { pathname } = useLocation();
  const go = useNavigate();
  const toast = useToast();
  const [searching, setSearching] = useState(false);
  const small = useMedia("(max-width: 1023px)");
  const [password, setPassword] = useState(false);

  const whoIsIt = (e: ApiError) => {
    if (e.code === "sign_in" || e.code === "new_password") me().then(onUser, () => undefined);
  };
  const plan = useLoad<Data>("/api/data", whoIsIt);
  const { again } = plan;
  /** What every page does with an answer that says: not you, or not this plan any more. */
  const stop = (e: ApiError) => (e.code === "stale" ? again() : whoIsIt(e));
  const revision = plan.data?.revision;

  // Someone else published, or this page was left open over the night: read the plan in use again (p5).
  useWhileSeen(() => {
    get<{ revision: number }>("/api/revision").then(
      (r) => {
        if (revision !== undefined && r.revision !== revision) {
          again();
          toast("The plan changed. You see the new one.");
        }
      },
      (e: unknown) => e instanceof ApiError && stop(e),
    );
  }, 60_000);

  const items = PAGES.map((p) => ({ ...p, current: pathname.startsWith(p.href) }));
  const title = items.find((i) => i.current)?.label ?? "Nexus";
  useEffect(() => {
    document.title = `${title} · Nexus`;
  }, [title]);

  const find = async (text: string): Promise<Command[]> => {
    if (!revision) return [];
    const { rows } = await get<Materials>(`/api/materials?months=6&revision=${revision}`);
    return rows
      .filter(finder(text))
      .slice(0, 20)
      .map((r) => ({ id: `m${r.n}`, label: `${r.code}  ${r.name}`, group: "Materials", run: () => void go(`/materials?view=all&open=${r.n}`) }));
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
          <Route path="/materials" element={<MaterialsView plan={plan.data} onStop={stop} />} />
          <Route path="/data" element={<DataView plan={plan.data} user={user} onStop={stop} onChange={again} />} />
          <Route path="*" element={<StopPage kind="missing" actions={<Button variant="main" onClick={() => void go("/materials")}>Open the materials</Button>} />} />
        </Routes>
      ) : plan.error ? (
        <Failed title="The plan could not be read" onRetry={again}>{plan.error.message}</Failed>
      ) : (
        <Loading rows={12} />
      )}
    </AppShell>
  );
}

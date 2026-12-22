import { Link } from "react-router";
import { useMe } from "@/auth/session";
import { GRANT_LABEL } from "@/auth/types";
import { Card } from "@/components/ui/states";
import { formatDateTime, UNKNOWN } from "@/lib/format";

/** What the application knows about the signed-in person. Changes are made by an administrator. */
export function ProfileCard() {
  const { data: me } = useMe();
  if (!me) return null;
  const rows: [string, string][] = [
    ["Full name", me.full_name],
    ["Username", me.username],
    ["Role", me.role_label],
    ["Position", me.position || UNKNOWN],
    ["Department", me.department || UNKNOWN],
    ["Email", me.email || UNKNOWN],
    ["Additional permissions", me.grants.map((g) => GRANT_LABEL[g]).join(", ") || "None"],
    ["Last sign-in", formatDateTime(me.last_login)],
  ];
  return (
    <Card className="p-4">
      <h2 className="font-medium">Profile</h2>
      <p className="mb-3 text-sm text-muted">An administrator can change these details.</p>
      <dl className="space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2">
            <dt className="text-muted">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <Link to="/account/password" className="mt-3 inline-block text-sm text-primary underline-offset-4 hover:underline">Change password</Link>
    </Card>
  );
}

import { Link } from "react-router";
import { useMe } from "@/auth/session";
import { GRANT_LABEL } from "@/auth/types";
import { Card } from "@/components/ui/states";
import { formatDateTime, UNKNOWN } from "@/lib/format";
import { DetailRow } from "./DetailRow";
import { PhotoField } from "./PhotoField";

/** What the application knows about the signed-in person. The photo is their own to change, the rest is an administrator's. */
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
      <p className="mb-3 text-sm text-muted">Shown to your colleagues. An administrator can change the details below.</p>
      <div className="mb-4"><PhotoField name={me.full_name} photo={me.photo} /></div>
      <dl className="space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <DetailRow key={label} label={label}>{value}</DetailRow>
        ))}
      </dl>
      <Link to="/account/password" className="mt-3 inline-block text-sm text-primary underline-offset-4 hover:underline">Change password</Link>
    </Card>
  );
}

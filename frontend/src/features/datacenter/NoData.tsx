import { Database } from "lucide-react";
import { Link } from "react-router";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/states";

/** Stands in for a screen that needs published data, with the next step for those who may publish. */
export function NoData({ title = "No planning data yet" }: { title?: string }) {
  const { data: me } = useMe();
  return (
    <Card>
      <EmptyState icon={<Database />} title={title}>
        {me?.capabilities.includes("publish_data") ? (
          <>
            This screen fills in once a snapshot is published. Upload the Odoo exports in Data Center, check the calculated preview, then publish it for everyone.
            <p className="mt-4"><Button asChild><Link to="/data-center">Upload the exports</Link></Button></p>
          </>
        ) : "This screen fills in once someone who can publish data uploads the Odoo exports and publishes a snapshot."}
      </EmptyState>
    </Card>
  );
}

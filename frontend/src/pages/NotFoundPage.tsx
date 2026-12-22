import { Link } from "react-router";
import { EmptyState } from "@/components/ui/states";

export function NotFoundPage() {
  return <EmptyState title="Page not found">Check the address, or go back to the <Link to="/" className="link">Overview</Link>.</EmptyState>;
}

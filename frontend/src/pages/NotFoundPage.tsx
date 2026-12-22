import { Card, EmptyState } from "@/components/ui/states";

export function NotFoundPage() {
  return (
    <Card>
      <EmptyState title="Page not found">Check the address or use the menu.</EmptyState>
    </Card>
  );
}

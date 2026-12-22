import { Star } from "lucide-react";
import { toast } from "sonner";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { type FavoriteKey, useFavorites, useSetFavorite } from "./api";

export function FavoriteButton({ item, label }: { item: FavoriteKey; label: string }) {
  const { data: me } = useMe();
  const favorites = useFavorites();
  const save = useSetFavorite();
  if (!me?.capabilities.includes("view_plan")) return null;
  const saved = favorites.data?.some((f) => f.kind === item.kind && f.key === item.key && f.uom === (item.uom ?? "")) ?? false;
  const on = save.isPending ? save.variables.on : saved;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-pressed={on}
      aria-label={`Favorite ${label}`}
      title={on ? "Remove from favorites" : "Add to favorites"}
      disabled={!favorites.data || save.isPending}
      onClick={() => save.mutate({ ...item, on: !saved }, { onError: (e) => toast.error(e.message) })}
    >
      <Star className={cn(on && "fill-warning text-warning")} />
    </Button>
  );
}

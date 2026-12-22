import { useState } from "react";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const SIZE = { sm: "size-5 rounded text-[10px]", md: "size-7 rounded-md text-xs", lg: "size-16 rounded-lg text-xl" };

/** Photo of a person, or their initials. Decorative: the name always stands beside it. */
export function Avatar({ name, photo, size = "md" }: { name: string; photo: string | null; size?: keyof typeof SIZE }) {
  const [broken, setBroken] = useState<string | null>(null);
  const shape = cn("shrink-0 select-none", SIZE[size]);
  if (photo && photo !== broken) return <img src={photo} alt="" onError={() => setBroken(photo)} className={cn("object-cover", shape)} />;
  return <span aria-hidden className={cn("grid place-items-center bg-brand font-semibold text-brand-fg", shape)}>{initials(name)}</span>;
}

/** A person in a table cell or a line of text. */
export function PersonName({ person }: { person: { full_name: string; photo: string | null } }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 align-middle">
      <Avatar name={person.full_name} photo={person.photo} size="sm" />
      <span className="truncate">{person.full_name}</span>
    </span>
  );
}

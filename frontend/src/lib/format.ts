export const PLANT_TIME_ZONE = "Asia/Riyadh";

const dateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: PLANT_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateOnly = new Intl.DateTimeFormat("en-GB", {
  timeZone: PLANT_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

/** Unknown values are shown as an em dash, never as zero. */
export const UNKNOWN = "—";

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return UNKNOWN;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? UNKNOWN : dateTime.format(d);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return UNKNOWN;
  const d = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  return Number.isNaN(d.getTime()) ? UNKNOWN : dateOnly.format(d);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

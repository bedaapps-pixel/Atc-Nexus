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

const monthOnly = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

/** The month of a date without a time, for example "Dec 2026". */
export const formatMonth = (value: string) => monthOnly.format(new Date(`${value}T12:00:00Z`));

/** Whole days from a snapshot date to today, both in plant time. */
export function daysOld(date: string): number {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: PLANT_TIME_ZONE }).format(new Date());
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000));
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** "1 order", "1,250 orders". */
export const plural = (count: number, one: string) => `${count.toLocaleString("en-US")} ${one}${count === 1 ? "" : "s"}`;

const quantity = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Up to two decimals. A real quantity never reads as zero: tiny values show as <0.01. */
export function formatQty(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return UNKNOWN;
  const n = Number(value);
  if (Number.isNaN(n)) return UNKNOWN;
  if (n !== 0 && Math.abs(n) < 0.005) return n < 0 ? "-<0.01" : "<0.01";
  return quantity.format(n);
}

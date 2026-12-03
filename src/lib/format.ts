/** Money arrives from the API as exact decimal strings; this only formats them for reading. */
export function naira(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n) : String(value);
}

/** Dates are shown in the time zone the businesses work in, whatever the staff member's laptop says. */
export function lagos(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }) : "—";
}

/** "AWAITING_PAYMENT" -> "Awaiting payment" */
export const words = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Time in the app as hours and minutes: "2h 5m", "40m", "<1m"; nothing recorded shows "—". */
export function duration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "—";
  if (seconds < 60) return "<1m";
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
}

/** "Today" / "Yesterday" / a short date, for a Lagos calendar day key "YYYY-MM-DD". */
export function dayLabel(day: string, now: Date = new Date()): string {
  const key = (d: Date) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);
  if (day === key(now)) return "Today";
  if (day === key(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" });
}

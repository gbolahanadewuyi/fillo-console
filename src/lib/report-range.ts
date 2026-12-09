import type { ReportRange } from "@/hooks/useControlApi";

const DAY = 86_400_000;
/** A Lagos calendar day, "YYYY-MM-DD". */
const lagosKey = (d: Date) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);
const shift = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** The ranges people ask for most, in Lagos days. */
export function presets(now: Date = new Date()): { label: string; range: ReportRange }[] {
  const today = lagosKey(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = shift(monthStart, -1);
  return [
    { label: "Today", range: { from: today, to: today } },
    { label: "Yesterday", range: { from: shift(today, -1), to: shift(today, -1) } },
    { label: "Last 7 days", range: { from: shift(today, -6), to: today } },
    { label: "Last 30 days", range: { from: shift(today, -29), to: today } },
    { label: "This month", range: { from: monthStart, to: today } },
    { label: "Last month", range: { from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd } },
  ];
}


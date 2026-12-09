import { useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useControlAttention, useControlOverview, type ControlOverview } from "@/hooks/useControlApi";
import { AttentionList, BUSINESS_KINDS } from "@/components/AttentionList";
import { QueryError } from "@/components/QueryError";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { naira } from "@/lib/format";

const Section = ({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <section className="space-y-3">
    <div className="flex items-center justify-between">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

function Stat({ to, label, value, children }: { to: string; label: string; value: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Card className="transition-colors hover:bg-muted/50">
      <Link to={to} className="block">
        <CardHeader className="pb-2">
          <CardDescription className="text-xs uppercase tracking-wider">{label}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold tracking-tight">{value}</div>
          <div className="mt-1 text-xs text-muted-foreground">{children}</div>
        </CardContent>
      </Link>
    </Card>
  );
}

/** The weekday it is in Lagos, for "this time last Thursday". */
const lagosWeekday = (now: Date) => now.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", weekday: "long" });

/** Against the same time on the same weekday last week. With nothing then, a percentage means nothing, so it says so. */
const againstLastWeek = (now: number, before: number, weekday: string) => {
  const when = `this time last ${weekday}`;
  if (now === before) return `same as ${when}`;
  if (before === 0) return `nothing by ${when}`;
  const pct = Math.round((Math.abs(now - before) / before) * 100);
  return pct === 0 ? `same as ${when}` : `${now > before ? "up" : "down"} ${pct}% on ${when}`;
};

function Today({ today }: { today: NonNullable<ControlOverview["today"]> }) {
  const weekday = lagosWeekday(new Date());
  const last = today.sameTimeLastWeek;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat to="/payments" label="Money recorded" value={naira(Math.round(Number(today.money)))}>
        {againstLastWeek(Number(today.money), Number(last.money), weekday)}
      </Stat>
      <Stat to="/orders" label="Orders placed" value={today.orders}>
        {againstLastWeek(today.orders, last.orders, weekday)}
      </Stat>
      <Stat to="/companies" label="Companies ordering" value={`${today.activeCompanies} of ${today.customers}`}>
        {againstLastWeek(today.activeCompanies, last.activeCompanies, weekday)}
      </Stat>
      <Stat to="/users" label="People in the app" value={today.people}>
        {againstLastWeek(today.people, last.people, weekday)}
      </Stat>
    </div>
  );
}

function Customers({ o }: { o: ControlOverview }) {
  const { organisations: org, adoption, people } = o;
  const part = (n: number, label: string, status: string) => (
    <Link key={status} to={`/companies?status=${status}`} className="hover:underline">
      {n} {label}
    </Link>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader className="pb-2">
          <CardDescription className="text-xs uppercase tracking-wider">Organisations</CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/companies" className="text-2xl font-bold tracking-tight hover:underline">
            {org.total}
          </Link>
          <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
            {part(org.active, "active", "active")}
            {part(org.trialing, "on trial", "trial")}
            {part(org.pastDue, "past due", "past_due")}
            {part(org.suspended, "suspended", "suspended")}
            {org.cancelled > 0 && part(org.cancelled, "cancelled", "canceled")}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            <Link to="/companies?sort=createdAt:desc" className="hover:underline">{adoption.newThisWeek} new this week</Link> · <Link to="/stations" className="hover:underline">{org.stations} stations</Link>
          </div>
        </CardContent>
      </Card>
      <Stat to="/users" label="People" value={people.active}>
        {people.signedIn7d} signed in this week · {people.addedThisWeek} added
      </Stat>
      {o.trialsEnding7d !== undefined && (
        <Stat to="/companies?status=trial" label="Trials ending" value={o.trialsEnding7d}>
          In the next 7 days
        </Stat>
      )}
      <Stat to="/companies" label="At risk" value={adoption.atRisk}>
        No order in 14 days
      </Stat>
      {o.mrr && (
        <Stat to="/plans" label="Monthly recurring revenue" value={naira(Math.round(Number(o.mrr.amount)))}>
          {o.mrr.paying} paying{o.mrr.noPlan > 0 ? ` · ${o.mrr.noPlan} active with no plan` : ""}
        </Stat>
      )}
    </div>
  );
}

function LastTwoWeeks({ usage }: { usage: ControlOverview["usage"] }) {
  const [metric, setMetric] = useState<"orders" | "payments">("orders");
  const empty = usage.days.every((d) => d.orders === 0 && d.payments === 0);
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-sm">Last 14 days</CardTitle>
          <div className="flex items-center gap-3">
            <div className="flex gap-1" role="group" aria-label="Chart metric">
              <Button size="sm" variant={metric === "orders" ? "default" : "outline"} aria-pressed={metric === "orders"} onClick={() => setMetric("orders")}>
                Orders
              </Button>
              <Button size="sm" variant={metric === "payments" ? "default" : "outline"} aria-pressed={metric === "payments"} onClick={() => setMetric("payments")}>
                Payments
              </Button>
            </div>
            <Link to="/reports" className="text-sm text-primary hover:underline">
              Reports →
            </Link>
          </div>
        </div>
      </CardHeader>
      <CardContent className="h-[220px]">
        {empty ? (
          <p className="text-sm text-muted-foreground">No orders or payments in the last 14 days.</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={usage.days}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} tickFormatter={(v: number) => (metric === "payments" ? `₦${(v / 1000).toFixed(0)}k` : String(v))} />
              <Tooltip formatter={(v: number) => [metric === "payments" ? naira(v) : v, metric === "payments" ? "Payments" : "Orders"]} />
              <Bar dataKey={metric} fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * What to check every day: what needs a person, today so far against the same time last week, and the state of the customer base.
 * Anything over a range of days is in Reports. For customers only. Fillo's own company and (unless asked) test companies are
 * left out, so test sales never look like customer activity. How the platform itself is doing (jobs, integrations, stuck events)
 * is the Platform health page, not here; a customer's own failing integration still shows as a line in Requires attention.
 */
export default function Dashboard() {
  // Test companies are never counted here, so test sales cannot look like customer activity.
  const { data: overview, isLoading, error, refetch } = useControlOverview();
  const { data: attention, error: attentionError } = useControlAttention();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <Link to="/activity" className="text-sm text-primary hover:underline">
          View activity →
        </Link>
      </div>

      <Section title="Requires attention">
        <Card>
          <CardContent className="pt-6">
            <AttentionList items={attention} error={attentionError} kinds={[...BUSINESS_KINDS, "integration"]} empty="Nothing needs you." limit={10} />
          </CardContent>
        </Card>
      </Section>

      {error ? (
        <QueryError error={error} onRetry={() => void refetch()} what="the overview" />
      ) : isLoading || !overview ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          {overview.today && (
            <Section title="Today so far">
              <Today today={overview.today} />
            </Section>
          )}
          <Section title="Customers">
            <Customers o={overview} />
          </Section>
          <LastTwoWeeks usage={overview.usage} />
        </>
      )}
    </div>
  );
}

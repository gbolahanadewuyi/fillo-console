import { useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { useControlReport, type CompaniesReport, type EngagementReport, type ReportRange, type RevenueReport, type UsageReport, type UsageRow } from "@/hooks/useControlApi";
import { QueryError } from "@/components/QueryError";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dayLabel, lagos, naira } from "@/lib/format";
import { downloadCsv, toCsv } from "@/lib/csv";
import { presets } from "@/lib/report-range";

const DAY = 86_400_000;
const dayCount = (r: ReportRange) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / DAY) + 1;
const short = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
const rangeText = (r: ReportRange) => (r.from === r.to ? short(r.from) : `${short(r.from)} to ${short(r.to)}`);

/** Against the same number of days just before. */
function against(now: number, before: number, days: number) {
  const when = `the ${days === 1 ? "day" : `${days} days`} before`;
  if (now === before) return `same as ${when}`;
  if (before === 0) return `nothing ${when}`;
  const pct = Math.round((Math.abs(now - before) / before) * 100);
  return pct === 0 ? `same as ${when}` : `${now > before ? "up" : "down"} ${pct}% on ${when}`;
}

function Figure({ label, value, children }: { label: string; value: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription className="text-xs uppercase tracking-wider">{label}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tracking-tight">{value}</div>
        {children && <div className="mt-1 text-xs text-muted-foreground">{children}</div>}
      </CardContent>
    </Card>
  );
}

function CsvButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="sm" variant="outline" onClick={onClick}>
      <Download className="mr-1 h-4 w-4" /> Download CSV
    </Button>
  );
}

function Loading({ error, retry }: { error: unknown; retry: () => void }) {
  return error ? <QueryError error={error} onRetry={retry} what="this report" /> : <Skeleton className="h-64 w-full" />;
}

function Usage({ r }: { r: UsageReport }) {
  const days = dayCount(r.range);
  const t = r.total;
  const b = r.before;
  const csv = () =>
    downloadCsv(
      `usage-${r.range.from}-to-${r.range.to}.csv`,
      toCsv(r.days, [
        { header: "Day", value: (d) => d.date },
        { header: "Orders placed", value: (d) => d.placed },
        { header: "Completed", value: (d) => d.completed },
        { header: "Still open", value: (d) => d.open },
        { header: "Cancelled", value: (d) => d.cancelled },
        { header: "WhatsApp orders", value: (d) => d.whatsapp },
        { header: "Money recorded", value: (d) => d.money },
        { header: "Refunds", value: (d) => d.refunds },
        { header: "Average order", value: (d) => d.averageOrder },
        { header: "Deliveries completed", value: (d) => d.deliveries },
      ]),
    );
  const money = (row: UsageRow) => Number(row.money);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Figure label="Orders placed" value={t.placed}>
          {t.completed} completed · {t.open} still open · {t.cancelled} cancelled
          <br />
          {against(t.placed, b.placed, days)}
        </Figure>
        <Figure label="Money recorded" value={naira(Math.round(money(t)))}>
          {Number(t.refunds) > 0 ? `${naira(t.refunds)} refunded · ` : ""}
          {against(money(t), money(b), days)}
        </Figure>
        <Figure label="Average order" value={naira(Math.round(Number(t.averageOrder)))}>
          {against(Number(t.averageOrder), Number(b.averageOrder), days)}
        </Figure>
        <Figure label="Deliveries completed" value={t.deliveries}>
          {against(t.deliveries, b.deliveries, days)}
        </Figure>
        <Figure label="WhatsApp orders" value={t.whatsapp}>
          {against(t.whatsapp, b.whatsapp, days)}
        </Figure>
      </div>
      {days > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Orders placed each day</CardTitle>
          </CardHeader>
          <CardContent className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={r.days}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="placed" name="Orders placed" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
      <div className="flex justify-end">
        <CsvButton onClick={csv} />
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Day</TableHead>
            <TableHead className="text-right">Placed</TableHead>
            <TableHead className="text-right">Completed</TableHead>
            <TableHead className="text-right">Open</TableHead>
            <TableHead className="text-right">Cancelled</TableHead>
            <TableHead className="text-right">Money</TableHead>
            <TableHead className="text-right">Refunds</TableHead>
            <TableHead className="text-right">Deliveries</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {[...r.days].reverse().map((d) => (
            <TableRow key={d.date}>
              <TableCell>{dayLabel(d.date)}</TableCell>
              <TableCell className="text-right tabular-nums">{d.placed}</TableCell>
              <TableCell className="text-right tabular-nums">{d.completed}</TableCell>
              <TableCell className="text-right tabular-nums">{d.open}</TableCell>
              <TableCell className="text-right tabular-nums">{d.cancelled}</TableCell>
              <TableCell className="text-right tabular-nums">{naira(d.money)}</TableCell>
              <TableCell className="text-right tabular-nums">{naira(d.refunds)}</TableCell>
              <TableCell className="text-right tabular-nums">{d.deliveries}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const FEATURE: Record<CompaniesReport["rows"][number]["features"][number], string> = { whatsapp: "WhatsApp", deliveries: "Deliveries", pos: "POS", cash: "Cash", accounting: "Accounting" };

function Companies({ r }: { r: CompaniesReport }) {
  const rows = [...r.rows].sort((a, b) => b.orders - a.orders || Number(b.money) - Number(a.money));
  const csv = () =>
    downloadCsv(
      `companies-${r.range.from}-to-${r.range.to}.csv`,
      toCsv(rows, [
        { header: "Company", value: (c) => c.name },
        { header: "Plan", value: (c) => c.plan ?? "" },
        { header: "Status", value: (c) => c.status },
        { header: "Trial ends", value: (c) => c.trialEndsAt?.slice(0, 10) ?? "" },
        { header: "Orders", value: (c) => c.orders },
        { header: "Money recorded", value: (c) => c.money },
        { header: "Average order", value: (c) => c.averageOrder },
        { header: "People", value: (c) => c.people },
        { header: "People active", value: (c) => c.activePeople },
        { header: "Last order", value: (c) => c.lastOrderAt ?? "" },
        { header: "Last sign-in", value: (c) => c.lastSignInAt ?? "" },
        { header: "Uses", value: (c) => c.features.map((f) => FEATURE[f]).join("; ") },
      ]),
    );
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <CsvButton onClick={csv} />
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Company</TableHead>
            <TableHead>Plan</TableHead>
            <TableHead className="text-right">Orders</TableHead>
            <TableHead className="text-right">Money</TableHead>
            <TableHead className="text-right">Average</TableHead>
            <TableHead className="text-right">Active people</TableHead>
            <TableHead>Last order</TableHead>
            <TableHead>Last sign-in</TableHead>
            <TableHead>Uses</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={9} className="text-muted-foreground">
                No customers yet.
              </TableCell>
            </TableRow>
          )}
          {rows.map((c) => (
            <TableRow key={c.id}>
              <TableCell>
                <Link to={`/companies/${c.id}`} className="font-medium text-primary hover:underline">
                  {c.name}
                </Link>
                <div className="text-xs text-muted-foreground">
                  {c.status.replace("_", " ")}
                  {c.trialEndsAt ? `, trial ends ${short(c.trialEndsAt.slice(0, 10))}` : ""}
                </div>
              </TableCell>
              <TableCell>{c.plan ?? "No plan"}</TableCell>
              <TableCell className="text-right tabular-nums">{c.orders}</TableCell>
              <TableCell className="text-right tabular-nums">{naira(c.money)}</TableCell>
              <TableCell className="text-right tabular-nums">{naira(c.averageOrder)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {c.activePeople} of {c.people}
              </TableCell>
              <TableCell>{lagos(c.lastOrderAt)}</TableCell>
              <TableCell>{lagos(c.lastSignInAt)}</TableCell>
              <TableCell>{c.features.map((f) => FEATURE[f]).join(", ") || "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Engagement({ r }: { r: EngagementReport }) {
  const partial = r.dataSince && r.dataSince > r.range.from;
  const csv = () =>
    downloadCsv(
      `engagement-${r.range.from}-to-${r.range.to}.csv`,
      toCsv(r.days, [
        { header: "Day", value: (d) => d.date },
        { header: "People in the app", value: (d) => d.people },
        { header: "Minutes per person", value: (d) => d.minutesPerPerson },
        { header: "Companies that ordered", value: (d) => d.companies },
      ]),
    );
  return (
    <div className="space-y-4">
      {partial && <p className="text-sm text-muted-foreground">Time in the app is recorded from {short(r.dataSince!)}.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Figure label="People in the app" value={r.people} />
        <Figure label="Minutes a day, each" value={r.minutesPerPersonDay} />
        <Figure label="Not signed in for 7 days" value={r.quietPeople.length} />
      </div>
      {r.quietCompanies && r.quietCompanies.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Ordering half as much or less</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {r.quietCompanies.map((c) => (
              <div key={c.id} className="flex justify-between gap-4">
                <Link to={`/companies/${c.id}`} className="text-primary hover:underline">
                  {c.name}
                </Link>
                <span className="tabular-nums text-muted-foreground">
                  {c.before} → {c.now} orders
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <div className="flex justify-end">
        <CsvButton onClick={csv} />
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Day</TableHead>
            <TableHead className="text-right">People in the app</TableHead>
            <TableHead className="text-right">Minutes each</TableHead>
            <TableHead className="text-right">Companies that ordered</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {[...r.days].reverse().map((d) => (
            <TableRow key={d.date}>
              <TableCell>{dayLabel(d.date)}</TableCell>
              <TableCell className="text-right tabular-nums">{r.dataSince && d.date < r.dataSince ? "—" : d.people}</TableCell>
              <TableCell className="text-right tabular-nums">{r.dataSince && d.date < r.dataSince ? "—" : d.minutesPerPerson}</TableCell>
              <TableCell className="text-right tabular-nums">{d.companies}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {r.quietPeople.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Not signed in for 7 days</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {r.quietPeople.slice(0, 50).map((p) => (
              <div key={p.id} className="flex justify-between gap-4">
                <span>
                  {p.name} ·{" "}
                  <Link to={`/companies/${p.companyId}`} className="text-primary hover:underline">
                    {p.company}
                  </Link>
                </span>
                <span className="text-muted-foreground">{p.lastSignInAt ? lagos(p.lastSignInAt) : "Never"}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Revenue({ r }: { r: RevenueReport }) {
  const csv = () =>
    downloadCsv(
      `revenue-${r.range.from}-to-${r.range.to}.csv`,
      toCsv(r.plans, [
        { header: "Plan", value: (p) => p.name },
        { header: "Price", value: (p) => p.price },
        { header: "Billed", value: (p) => p.billingCycle },
        { header: "Paying companies", value: (p) => p.paying },
        { header: "Monthly", value: (p) => p.monthly },
      ]),
    );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Figure label="Monthly recurring revenue" value={naira(Math.round(Number(r.mrr.amount)))}>
          From plan prices{r.mrr.noPlan > 0 ? ` · ${r.mrr.noPlan} active with no plan` : ""}
        </Figure>
        <Figure label="Paying" value={r.paying}>
          {r.pastDue} past due · {r.suspended} suspended · {r.cancelled} cancelled
        </Figure>
        <Figure label="On trial" value={r.trialing}>
          {r.trialsEnding.length} ending in these days
        </Figure>
        <Figure label="New companies" value={r.newCompanies} />
      </div>
      <div className="flex justify-end">
        <CsvButton onClick={csv} />
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Plan</TableHead>
            <TableHead className="text-right">Price</TableHead>
            <TableHead>Billed</TableHead>
            <TableHead className="text-right">Paying</TableHead>
            <TableHead className="text-right">Monthly</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {r.plans.map((p) => (
            <TableRow key={p.id}>
              <TableCell>{p.name}</TableCell>
              <TableCell className="text-right tabular-nums">{naira(p.price)}</TableCell>
              <TableCell>{p.billingCycle}</TableCell>
              <TableCell className="text-right tabular-nums">{p.paying}</TableCell>
              <TableCell className="text-right tabular-nums">{naira(p.monthly)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {r.trialsEnding.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Trials ending</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {r.trialsEnding.map((c) => (
              <div key={c.id} className="flex justify-between gap-4">
                <Link to={`/companies/${c.id}`} className="text-primary hover:underline">
                  {c.name}
                </Link>
                <span className="text-muted-foreground">{lagos(c.trialEndsAt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

type Tab = "usage" | "companies" | "engagement" | "revenue";

/** Fillo's own analysis over any Lagos days: what the Dashboard shows for today, over longer stretches, plus each customer, engagement and income. */
export default function Reports() {
  const { user } = useAuth();
  const seesBilling = can(user?.platformRole, "billing.manage");
  const [range, setRange] = useState<ReportRange>(() => presets()[3]!.range);
  const [includeTest, setIncludeTest] = useState(false);
  const [tab, setTab] = useState<Tab>("usage");
  const usage = useControlReport("usage", range, includeTest, tab === "usage");
  const companies = useControlReport("companies", range, includeTest, tab === "companies");
  const engagement = useControlReport("engagement", range, includeTest, tab === "engagement");
  const revenue = useControlReport("revenue", range, includeTest, tab === "revenue" && seesBilling);
  const choose = (next: ReportRange) => {
    if (next.from && next.to && next.from <= next.to) setRange(next);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground">{rangeText(range)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="include-test" checked={includeTest} onCheckedChange={setIncludeTest} aria-label="Include test companies" />
          <Label htmlFor="include-test" className="text-sm">
            Include test companies
          </Label>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {presets().map((p) => (
          <Button key={p.label} size="sm" variant={p.range.from === range.from && p.range.to === range.to ? "default" : "outline"} onClick={() => choose(p.range)}>
            {p.label}
          </Button>
        ))}
        <Input type="date" aria-label="From" className="h-9 w-auto" value={range.from} max={range.to} onChange={(e) => choose({ ...range, from: e.target.value })} />
        <Input type="date" aria-label="To" className="h-9 w-auto" value={range.to} min={range.from} onChange={(e) => choose({ ...range, to: e.target.value })} />
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          <TabsTrigger value="usage">Usage</TabsTrigger>
          <TabsTrigger value="companies">Companies</TabsTrigger>
          <TabsTrigger value="engagement">Engagement</TabsTrigger>
          {seesBilling && <TabsTrigger value="revenue">Revenue</TabsTrigger>}
        </TabsList>
        <TabsContent value="usage" className="pt-4">
          {usage.data ? <Usage r={usage.data} /> : <Loading error={usage.error} retry={() => void usage.refetch()} />}
        </TabsContent>
        <TabsContent value="companies" className="pt-4">
          {companies.data ? <Companies r={companies.data} /> : <Loading error={companies.error} retry={() => void companies.refetch()} />}
        </TabsContent>
        <TabsContent value="engagement" className="pt-4">
          {engagement.data ? <Engagement r={engagement.data} /> : <Loading error={engagement.error} retry={() => void engagement.refetch()} />}
        </TabsContent>
        {seesBilling && (
          <TabsContent value="revenue" className="pt-4">
            {revenue.data ? <Revenue r={revenue.data} /> : <Loading error={revenue.error} retry={() => void revenue.refetch()} />}
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

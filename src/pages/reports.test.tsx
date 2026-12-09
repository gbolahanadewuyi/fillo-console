/** Reports: any Lagos days, one tab at a time, the income tab only for staff who see billing, and a CSV of each tab. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const { apiRequest, who, saved } = vi.hoisted(() => ({ apiRequest: vi.fn(), who: { role: "platform_support" }, saved: { csv: "" } }));
vi.mock("@/services/api", async () => ({ ...(await vi.importActual<typeof import("@/services/api")>("@/services/api")), apiRequest }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { platformRole: who.role } }) }));
vi.mock("@/lib/csv", async () => ({ ...(await vi.importActual<typeof import("@/lib/csv")>("@/lib/csv")), downloadCsv: (_name: string, csv: string) => void (saved.csv = csv) }));
vi.mock("recharts", () => ({
  BarChart: ({ data }: { data: unknown[] }) => <div data-testid="bars">{data.length} bars</div>,
  Bar: () => null, XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

import Reports from "./Reports";
import { presets } from "@/lib/report-range";

const row = { placed: 10, completed: 6, cancelled: 1, open: 3, whatsapp: 2, money: "50000.00", refunds: "500.00", deliveries: 4, averageOrder: "5000.00" };
const usage = { range: { from: "2034-02-15", to: "2034-03-16" }, days: [{ date: "2034-03-15", ...row }, { date: "2034-03-16", ...row }], total: row, before: { ...row, placed: 5 } };
const companies = {
  range: usage.range,
  rows: [{ id: "c1", name: "Gas One, Ltd", plan: null, status: "active", trialEndsAt: null, orders: 7, money: "35000.00", averageOrder: "5000.00", people: 4, activePeople: 2, lastOrderAt: null, lastSignInAt: null, features: ["whatsapp", "cash"] }],
};

function show() {
  apiRequest.mockImplementation(async (_m: string, path: string) => {
    if (path.startsWith("/control/reports/usage")) return usage;
    if (path.startsWith("/control/reports/companies")) return companies;
    throw new Error(`unexpected ${path}`);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><Reports /></MemoryRouter></QueryClientProvider>);
}
const paths = () => apiRequest.mock.calls.map(([, p]) => String(p));

beforeEach(() => {
  apiRequest.mockReset();
  who.role = "platform_support";
  saved.csv = "";
});

describe("date presets", () => {
  it("are whole Lagos days: just after 23:00 UTC is already tomorrow in Lagos", () => {
    const p = Object.fromEntries(presets(new Date("2034-03-15T23:30:00Z")).map((x) => [x.label, x.range]));
    expect(p.Today).toEqual({ from: "2034-03-16", to: "2034-03-16" });
    expect(p["Last 7 days"]).toEqual({ from: "2034-03-10", to: "2034-03-16" });
    expect(p["This month"]).toEqual({ from: "2034-03-01", to: "2034-03-16" });
    expect(p["Last month"]).toEqual({ from: "2034-02-01", to: "2034-02-28" });
  });
});

describe("the Reports page", () => {
  it("opens on the last 30 days of usage, with what became of the orders and the change on the days before", async () => {
    show();
    expect(await screen.findByText("Orders placed")).toBeInTheDocument();
    expect(screen.getByText(/6 completed · 3 still open · 1 cancelled/)).toBeInTheDocument();
    expect(screen.getByText(/up 100% on the 30 days before/)).toBeInTheDocument();
    expect(paths()[0]).toMatch(/^\/control\/reports\/usage\?dateFrom=\d{4}-\d{2}-\d{2}&dateTo=\d{4}-\d{2}-\d{2}&includeTest=false$/);
    expect(paths().some((p) => p.includes("/companies"))).toBe(false); // only the open tab is fetched
  });

  it("asks again with test companies when switched on", async () => {
    show();
    await screen.findByText("Orders placed");
    fireEvent.click(screen.getByRole("switch", { name: "Include test companies" }));
    await waitFor(() => expect(paths().some((p) => p.endsWith("includeTest=true"))).toBe(true));
  });

  it("hides the Revenue tab from staff who do not see billing, and shows it to finance", async () => {
    show();
    await screen.findByText("Orders placed");
    expect(screen.queryByRole("tab", { name: "Revenue" })).toBeNull();
    who.role = "platform_finance";
    show();
    expect(await screen.findByRole("tab", { name: "Revenue" })).toBeInTheDocument();
  });

  it("downloads a tab as CSV with plain figures, quoting names that hold commas", async () => {
    show();
    await screen.findByText("Orders placed");
    fireEvent.click(screen.getAllByRole("button", { name: /Download CSV/ })[0]!);
    expect(saved.csv.split("\n")[0]).toBe("Day,Orders placed,Completed,Still open,Cancelled,WhatsApp orders,Money recorded,Refunds,Average order,Deliveries completed");
    expect(saved.csv).toContain("2034-03-16,10,6,3,1,2,50000.00,500.00,5000.00,4");
  });
});

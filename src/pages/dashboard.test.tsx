/** The dashboard: what needs a person, who uses Fillo and how much, for customers only. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "@/services/api";

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/services/api", async () => ({ ...(await vi.importActual<typeof import("@/services/api")>("@/services/api")), apiRequest }));
vi.mock("recharts", () => ({
  BarChart: ({ data }: { data: unknown[] }) => <div data-testid="bars">{data.length} bars</div>,
  Bar: () => null, XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

import Dashboard from "./Dashboard";

const days = (orders: number, payments: number) => Array.from({ length: 14 }, (_, i) => ({ date: `2030-01-${String(i + 3).padStart(2, "0")}`, orders: i === 13 ? orders : 0, payments: i === 13 ? payments : 0 }));
const overview = (over: Record<string, unknown> = {}) => ({
  organisations: { total: 3, active: 2, trialing: 1, pastDue: 0, suspended: 0, cancelled: 0, stations: 4, users: 14, testExcluded: 1 },
  adoption: { active7d: 2, newThisWeek: 1, newLastWeek: 0, atRisk: 1 },
  people: { active: 14, signedIn7d: 9, addedThisWeek: 2 },
  usage: { days: days(5, 12000), orders7d: 5, ordersPrev7d: 3, payments7d: 12000, paymentsPrev7d: 12000, whatsappOrders7d: 2, ordersCompleted7d: 4, ordersCompletedPrev7d: 6, deliveriesCompleted7d: 3, deliveriesCompletedPrev7d: 3 },
  today: { money: "45000.00", orders: 5, activeCompanies: 2, people: 6, customers: 3, sameTimeLastWeek: { money: "30000.00", orders: 5, activeCompanies: 0, people: 8 } },
  trialsEnding7d: 1,
  ...over,
});

function api(ov: object = overview(), attention: unknown[] = []) {
  apiRequest.mockImplementation(async (_m: string, path: string) => {
    if (path.startsWith("/control/overview")) return ov;
    if (path.startsWith("/control/attention")) return { data: attention };
    return { data: [], page: 1, pageSize: 8, total: 0, totalPages: 1 };
  });
}
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><Dashboard /></MemoryRouter></QueryClientProvider>);
}
const calls = (prefix: string) => apiRequest.mock.calls.filter(([, path]) => String(path).startsWith(prefix)).map(([, path]) => String(path));

beforeEach(() => {
  apiRequest.mockReset();
});

describe("requires attention", () => {
  it("lists what a person should look at, each line a link to where it is dealt with", async () => {
    api(overview(), [
      { id: "company:c1", severity: "critical", kind: "company_suspended", title: "Real Gas Ltd is suspended", detail: "unpaid", companyId: "c1" },
      { id: "cases:open", severity: "warning", kind: "support_cases", title: "2 open support cases", detail: "The oldest has been open 1 day." },
      { id: "pos:c1", severity: "warning", kind: "pos_unmatched", title: "Real Gas Ltd has 2 payments not matched to an order", detail: "₦5,000", companyId: "c1" },
      { id: "trial:c2", severity: "warning", kind: "trial_ending", title: "Other Gas's trial ends in 3 days", detail: "x", companyId: "c2" },
      { id: "integration:w1", severity: "critical", kind: "integration", title: "whatsapp for Real Gas Ltd is failing", detail: "Meta answered 401", companyId: "c1" },
    ]);
    show();
    expect((await screen.findByText("Real Gas Ltd is suspended")).closest("a")).toHaveAttribute("href", "/companies/c1");
    expect(screen.getByText("2 open support cases").closest("a")).toHaveAttribute("href", "/cases");
    expect(screen.getByText(/not matched to an order/).closest("a")).toHaveAttribute("href", "/payments?companyId=c1&matched=no&status=SUCCESSFUL");
    expect(screen.getByText(/trial ends in 3 days/).closest("a")).toHaveAttribute("href", "/companies/c2");
    expect(screen.getByText("whatsapp for Real Gas Ltd is failing")).toBeInTheDocument(); // a customer's broken integration is a customer problem
  });

  it("platform-only problems are not in the list; they have their own page", async () => {
    api(overview(), [{ id: "job:x", severity: "warning", kind: "job", title: "notify-sweep has stopped running", detail: "It should run every 5 minutes." }]);
    show();
    expect(await screen.findByText("Nothing needs you.")).toBeInTheDocument();
    expect(screen.queryByText(/notify-sweep/)).not.toBeInTheDocument();
  });

  it("a failed request says so instead of claiming all is well", async () => {
    apiRequest.mockImplementation(async (_m: string, path: string) => {
      if (path.startsWith("/control/attention")) throw new ApiError(500, "attention is down");
      return overview();
    });
    show();
    expect(await screen.findByText(/couldn't load the attention list/i)).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs you.")).not.toBeInTheDocument();
  });
});

describe("platform health", () => {
  it("is not on the dashboard: it has its own page", async () => {
    api();
    show();
    await screen.findByText("Customers");
    expect(screen.queryByRole("heading", { name: "Platform health" })).not.toBeInTheDocument();
    for (const tech of [/Responding/, /Background jobs/, /Stuck notifications/, /API and database/]) expect(screen.queryByText(tech)).not.toBeInTheDocument();
    expect(calls("/control/jobs")).toEqual([]);
  });
});

describe("adoption and usage", () => {
  it("separates registered organisations from those actually using Fillo, and each part links to the filtered list", async () => {
    api();
    show();
    expect(await screen.findByRole("link", { name: "1 on trial" })).toHaveAttribute("href", "/companies?status=trial");
    expect(screen.getByRole("link", { name: "0 suspended" })).toHaveAttribute("href", "/companies?status=suspended");
    expect(screen.getByRole("link", { name: "4 stations" })).toHaveAttribute("href", "/stations");
    expect(screen.getByRole("link", { name: "1 new this week" })).toHaveAttribute("href", "/companies?sort=createdAt:desc");
  });

  it("People is a summary card: active people, how many signed in this week, how many were added", async () => {
    api();
    show();
    const card = (await screen.findByText("People")).closest("a")!;
    expect(card).toHaveAttribute("href", "/users");
    expect(card).toHaveTextContent("14");
    expect(card).toHaveTextContent("9 signed in this week · 2 added");
  });

  it("today so far shows last week's figure at the same time on the same weekday, never the whole of yesterday", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T13:15:00Z")); // Thursday, 2:15 pm in Lagos
    try {
      api();
      show();
      const money = (await screen.findByText("Money recorded")).closest("a")!;
      expect(money).toHaveTextContent("₦45,000");
      expect(money).toHaveTextContent("₦30,000 by 2:15 pm last Thursday");
      expect(screen.getByText("Orders placed").closest("a")).toHaveTextContent("5 by 2:15 pm last Thursday");
      expect(screen.getByText("Companies ordering").closest("a")).toHaveTextContent("2 of 3");
      expect(screen.getByText("Companies ordering").closest("a")).toHaveTextContent("0 by 2:15 pm last Thursday");
      expect(screen.getByText("People in the app").closest("a")).toHaveTextContent("8 by 2:15 pm last Thursday");
      expect(screen.queryByText(/same as|this time last/)).toBeNull();
      expect(screen.getByText("Trials ending").closest("a")).toHaveAttribute("href", "/companies?status=trial");
    } finally {
      vi.useRealTimers();
    }
  });

  it("monthly recurring revenue shows only when the API sends it (staff who see billing)", async () => {
    api();
    const first = show();
    await screen.findByText("Customers");
    expect(screen.queryByText("Monthly recurring revenue")).toBeNull();
    first.unmount();
    api(overview({ mrr: { amount: "250000.00", paying: 2, noPlan: 1 } }));
    show();
    const mrr = (await screen.findByText("Monthly recurring revenue")).closest("a")!;
    expect(mrr).toHaveTextContent("₦250,000");
    expect(mrr).toHaveTextContent("2 paying · 1 active with no plan");
  });

  it("a cancelled organisation is shown, and is not counted as one that could be active", async () => {
    api(overview({ organisations: { total: 4, active: 2, trialing: 1, pastDue: 0, suspended: 0, cancelled: 1, stations: 4, users: 14, testExcluded: 0 } }));
    show();
    expect(await screen.findByRole("link", { name: "1 cancelled" })).toHaveAttribute("href", "/companies?status=canceled");
  });

  it("draws the last 14 days and leads on to Reports for anything longer", async () => {
    api();
    show();
    expect(await screen.findByTestId("bars")).toHaveTextContent("14 bars");
    expect(screen.getByRole("link", { name: "Reports →" })).toHaveAttribute("href", "/reports");
    expect(screen.queryByText("Orders completed")).toBeNull(); // ranges live in Reports
  });

  it("with nothing in 14 days it says so instead of drawing an empty chart", async () => {
    api(overview({ usage: { days: days(0, 0), orders7d: 0, ordersPrev7d: 0, payments7d: 0, paymentsPrev7d: 0, whatsappOrders7d: 0, ordersCompleted7d: 0, ordersCompletedPrev7d: 0, deliveriesCompleted7d: 0, deliveriesCompletedPrev7d: 0 } }));
    show();
    expect(await screen.findByText("No orders or payments in the last 14 days.")).toBeInTheDocument();
    expect(screen.queryByTestId("bars")).not.toBeInTheDocument();
  });

  it("an overview that cannot load says so and shows no numbers", async () => {
    apiRequest.mockImplementation(async (_m: string, path: string) => {
      if (path.startsWith("/control/overview")) throw new ApiError(500, "overview is down");
      return { data: [] };
    });
    show();
    expect(await screen.findByText(/couldn't load the overview/i)).toBeInTheDocument();
    expect(screen.queryByText("Customers")).not.toBeInTheDocument();
  });
});

describe("test companies and wording", () => {
  it("are always left out, with no switch to include them and no timezone or helper wording", async () => {
    api();
    show();
    expect(await screen.findByText("Last 14 days")).toBeInTheDocument();
    expect(calls("/control/overview")).toEqual(["/control/overview?includeTest=false"]);
    expect(calls("/control/attention")).toEqual(["/control/attention?includeTest=false"]);
    expect(screen.queryByRole("switch", { name: "Include test companies" })).toBeNull();
    expect(screen.queryByText(/Lagos/)).toBeNull();
    expect(screen.queryByText(/own books/)).toBeNull();
    expect(screen.queryByText(/WhatsApp/)).toBeNull();
  });
});

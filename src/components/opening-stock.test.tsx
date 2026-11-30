import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/services/api", async () => ({ ...(await vi.importActual<typeof import("@/services/api")>("@/services/api")), apiRequest }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { platformRole: "platform_admin" } }) }));
const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

import { OpeningStock } from "./OpeningStock";

const options = (cylinderStock: boolean) => ({
  mode: "RETAIL",
  station: { id: "s1", name: "Wuse II" },
  cylinderStock,
  activeProducts: 2,
  current: [],
  recorded: [],
  products: [
    { id: "gas", name: "Cooking gas", category: "LPG", unit: "KG", purchasePrice: "1000.00" },
    { id: "hose", name: "Hose", category: "RETAIL", unit: "UNIT", purchasePrice: "500.00" },
  ],
});

function setup(cylinderStock: boolean) {
  apiRequest.mockImplementation((method: string, path: string) => {
    if (method === "GET" && path.startsWith("/control/stations")) return Promise.resolve({ data: [{ id: "s1", name: "Wuse II" }], total: 1, page: 1, pageSize: 50 });
    if (method === "GET") return Promise.resolve(options(cylinderStock));
    return Promise.resolve([]);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <OpeningStock companyId="c1" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  apiRequest.mockReset();
  toast.mockReset();
});

describe("OpeningStock", () => {
  it("needs a reason, then records the figures for the station, with gas on cylinders when the company uses them", async () => {
    setup(true);
    fireEvent.change(await screen.findByLabelText("Cooking gas quantity"), { target: { value: "3277.3" } });
    fireEvent.change(screen.getByLabelText("Cooking gas on cylinders"), { target: { value: "82" } });
    const save = screen.getByRole("button", { name: "Record opening stock" });
    expect(save).toBeDisabled(); // no reason yet
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Onboarding stock count" } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("POST", "/control/companies/c1/opening-stock", {
        stationId: "s1",
        reason: "Onboarding stock count",
        lines: [{ productId: "gas", quantity: "3277.3", cylinderQuantity: "82" }],
      }),
    );
  });

  it("offers no cylinder column when the company does not use them", async () => {
    setup(false);
    await screen.findByLabelText("Cooking gas quantity");
    expect(screen.queryByLabelText("Cooking gas on cylinders")).toBeNull();
  });

  it("lists what was already recorded, with who and why, instead of an empty page", async () => {
    apiRequest.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path.startsWith("/control/stations")) return Promise.resolve({ data: [{ id: "s1", name: "Main Station" }], total: 1, page: 1, pageSize: 50 });
      return Promise.resolve({
        mode: "RETAIL",
        station: { id: "s1", name: "Main Station" },
        cylinderStock: true,
        activeProducts: 1,
        products: [],
        current: [{ productId: "lpg", product: "LPG", unit: "KG", category: "LPG", main: 3277.3, cylinders: 82, unitCost: "850.0000", correctable: true, why: null }],
        recorded: [
          { id: "m1", product: "LPG", unit: "KG", location: "MAIN", quantity: "3277.300", unitCost: "850.0000", note: "Opening stock entered by Fillo: Onboarding", recordedBy: "Fillo Owner", recordedAt: "2026-11-30T20:00:00.000Z" },
          { id: "m2", product: "LPG", unit: "KG", location: "CYLINDERS", quantity: "82.000", unitCost: "850.0000", note: null, recordedBy: "Fillo Owner", recordedAt: "2026-11-30T20:00:00.000Z" },
        ],
      });
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OpeningStock companyId="c1" />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("History at Main Station")).toBeInTheDocument();
    expect(screen.getByText("Delivery cylinders")).toBeInTheDocument();
    expect(screen.getAllByText("Fillo Owner")).toHaveLength(2);
    expect(screen.getByText(/Onboarding/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing left to enter/)).toBeInTheDocument();
  });

  it("replaces a wrong opening figure: figures prefilled, a reason needed, then sent for the station and product", async () => {
    apiRequest.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path.startsWith("/control/stations")) return Promise.resolve({ data: [{ id: "s1", name: "Main Station" }], total: 1, page: 1, pageSize: 50 });
      if (method === "GET") {
        return Promise.resolve({
          mode: "RETAIL",
          station: { id: "s1", name: "Main Station" },
          cylinderStock: true,
          activeProducts: 1,
          products: [],
          recorded: [],
          current: [
            { productId: "lpg", product: "LPG", unit: "KG", category: "LPG", main: 3277.3, cylinders: 82, unitCost: "850.0000", correctable: true, why: null },
            { productId: "hose", product: "Hose", unit: "UNIT", category: "RETAIL", main: 5, cylinders: 0, unitCost: "500.0000", correctable: false, why: "There have been sales, purchases, counts or cylinder moves since. Use a stock count." },
          ],
        });
      }
      return Promise.resolve([]);
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OpeningStock companyId="c1" />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/There have been sales/)).toBeInTheDocument(); // the hose cannot be replaced, and says why
    expect(screen.getAllByRole("button", { name: "Correct" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Correct" }));
    expect(await screen.findByDisplayValue("3277.3")).toBeInTheDocument();
    expect(screen.getByDisplayValue("82")).toBeInTheDocument();
    const replace = screen.getByRole("button", { name: "Replace opening stock" });
    expect(replace).toBeDisabled(); // no reason yet
    fireEvent.change(screen.getByLabelText(/Main stock/), { target: { value: "3270" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Typed the wrong figure" } });
    fireEvent.click(replace);
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("POST", "/control/companies/c1/opening-stock/correct", {
        stationId: "s1",
        productId: "lpg",
        quantity: "3270",
        cylinderQuantity: "82",
        unitCost: "850",
        reason: "Typed the wrong figure",
      }),
    );
  });

  it("says so when the company has no products yet, instead of claiming they all have stock", async () => {
    apiRequest.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path.startsWith("/control/stations")) return Promise.resolve({ data: [{ id: "s1", name: "Main Station" }], total: 1, page: 1, pageSize: 50 });
      return Promise.resolve({ mode: "RETAIL", station: { id: "s1", name: "Main Station" }, cylinderStock: false, activeProducts: 0, current: [], recorded: [], products: [] });
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OpeningStock companyId="c1" />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/has no products yet/)).toBeInTheDocument();
  });

  it("refuses a quantity that is not a number", async () => {
    setup(false);
    fireEvent.change(await screen.findByLabelText("Hose quantity"), { target: { value: "abc" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Onboarding stock count" } });
    expect(screen.getByRole("button", { name: "Record opening stock" })).toBeDisabled();
    expect(screen.getByText(/Enter Hose as a number above zero/)).toBeInTheDocument();
  });
});

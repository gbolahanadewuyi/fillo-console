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

  it("refuses a quantity that is not a number", async () => {
    setup(false);
    fireEvent.change(await screen.findByLabelText("Hose quantity"), { target: { value: "abc" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Onboarding stock count" } });
    expect(screen.getByRole("button", { name: "Record opening stock" })).toBeDisabled();
    expect(screen.getByText(/Enter Hose as a number above zero/)).toBeInTheDocument();
  });
});

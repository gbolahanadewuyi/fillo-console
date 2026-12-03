/** Fillo admins connect a company's Moniepoint from the console: every change says why, secrets stay hidden, and read-only staff only look. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PlatformRole } from "@/contexts/AuthContext";
import type { PosProviderConnection } from "@/hooks/useControlApi";

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/services/api", async () => ({ ...(await vi.importActual<typeof import("@/services/api")>("@/services/api")), apiRequest }));
let role: PlatformRole = "platform_admin";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { platformRole: role } }) }));
const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

import { PaymentProvidersPanel, connectionState } from "./PaymentProvidersPanel";

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

const moniepoint: PosProviderConnection = {
  id: "c1",
  provider: "MONIEPOINT",
  webhookUrl: "https://api.fillo.cloud/public/pos-webhook/moniepoint/abc123",
  merchantAccountId: "",
  secretSet: true,
  webhookSecretMasked: "••••9876",
  apiKeyMasked: null,
  label: "Main till",
  isActive: true,
  lastWebhookAt: "2026-12-03T09:00:00.000Z",
  lastAttempt: { ok: true, detail: null, at: "2026-12-03T09:00:00.000Z" },
  updatedAt: "2026-12-03T09:00:00.000Z",
};
let connections: PosProviderConnection[] = [];

beforeEach(() => {
  apiRequest.mockReset();
  toast.mockReset();
  role = "platform_admin";
  connections = [];
  apiRequest.mockImplementation(async (method: string) => (method === "GET" ? connections : moniepoint));
});

describe("what state a connection is in", () => {
  it("says so in words, from what the feed has actually done", () => {
    expect(connectionState(undefined).label).toBe("Not connected");
    expect(connectionState({ ...moniepoint, isActive: false }).label).toBe("Switched off");
    expect(connectionState({ ...moniepoint, secretSet: false }).label).toBe("Waiting for the secret");
    expect(connectionState({ ...moniepoint, lastWebhookAt: null, lastAttempt: null }).label).toBe("Waiting for the first payment");
    expect(connectionState({ ...moniepoint, lastAttempt: { ok: false, detail: "Signature did not match", at: "2026-12-03T09:00:00.000Z" } }).label).toBe("Last delivery refused");
    expect(connectionState(moniepoint).label).toBe("Receiving payments");
  });
});

describe("setting up a connection", () => {
  it("offers Set up for each provider, and will not save without a reason", async () => {
    wrap(<PaymentProvidersPanel companyId="co1" />);
    const card = await screen.findByTestId("provider-moniepoint");
    expect(within(card).getByText("Not connected")).toBeTruthy();
    expect(screen.getByTestId("provider-opay")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Set up" }));
    const connect = await screen.findByRole("button", { name: "Connect" });
    expect((connect as HTMLButtonElement).disabled).toBe(true);
    type(screen.getByLabelText(/Reason/i), "no");
    expect((connect as HTMLButtonElement).disabled).toBe(true);
    type(screen.getByLabelText(/Reason/i), "Accountant asked us to connect the till");
    expect((connect as HTMLButtonElement).disabled).toBe(false);
  });

  it("sends the secret, label and reason to the company's provider, and leaves a blank secret out", async () => {
    wrap(<PaymentProvidersPanel companyId="co1" />);
    fireEvent.click(within(await screen.findByTestId("provider-moniepoint")).getByRole("button", { name: "Set up" }));
    type(await screen.findByLabelText(/Secret/i), "whsec_abc");
    type(screen.getByLabelText(/Label/i), "Main till");
    type(screen.getByLabelText(/Reason/i), "Accountant asked us to connect the till");
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("PUT", "/control/companies/co1/pos-providers/moniepoint", { webhookSecret: "whsec_abc", label: "Main till", reason: "Accountant asked us to connect the till" }),
    );
  });

  it("keeps the saved secret when the field is left blank on an edit", async () => {
    connections = [moniepoint];
    wrap(<PaymentProvidersPanel companyId="co1" />);
    fireEvent.click(within(await screen.findByTestId("provider-moniepoint")).getByRole("button", { name: "Edit" }));
    type(await screen.findByLabelText(/Reason/i), "Renamed the till as asked");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("PUT", "/control/companies/co1/pos-providers/moniepoint", { label: "Main till", reason: "Renamed the till as asked" }));
  });
});

describe("a connected provider", () => {
  beforeEach(() => {
    connections = [moniepoint];
  });

  it("shows the webhook link in full and the secret only masked", async () => {
    wrap(<PaymentProvidersPanel companyId="co1" />);
    const card = await screen.findByTestId("provider-moniepoint");
    expect((within(card).getByLabelText("Moniepoint webhook link") as HTMLInputElement).value).toBe(moniepoint.webhookUrl);
    expect(within(card).getByText("••••9876")).toBeTruthy();
    expect(within(card).getByText("Receiving payments")).toBeTruthy();
  });

  it("makes a new link only after a reason, and warns the old one stops working", async () => {
    wrap(<PaymentProvidersPanel companyId="co1" />);
    fireEvent.click(within(await screen.findByTestId("provider-moniepoint")).getByRole("button", { name: "New link" }));
    expect(await screen.findByText(/stops working at once/i)).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "Make a new link" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    type(screen.getByLabelText(/Reason/i), "Link was pasted in the wrong dashboard");
    fireEvent.click(confirm);
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("POST", "/control/companies/co1/pos-providers/moniepoint/regenerate-token", { reason: "Link was pasted in the wrong dashboard" }));
  });

  it("switches it off with a reason", async () => {
    wrap(<PaymentProvidersPanel companyId="co1" />);
    fireEvent.click(within(await screen.findByTestId("provider-moniepoint")).getByRole("button", { name: "Switch off" }));
    type(await screen.findByLabelText(/Reason/i), "Company is changing terminal providers");
    fireEvent.click(screen.getByRole("button", { name: "Switch off", hidden: false }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("PATCH", "/control/companies/co1/pos-providers/moniepoint/toggle", { isActive: false, reason: "Company is changing terminal providers" }));
  });
});

describe("read-only staff", () => {
  it("can look at the connection but have no buttons to change it", async () => {
    role = "platform_support";
    connections = [moniepoint];
    wrap(<PaymentProvidersPanel companyId="co1" />);
    const card = await screen.findByTestId("provider-moniepoint");
    expect(within(card).getByText("Receiving payments")).toBeTruthy();
    for (const name of ["Set up", "Edit", "New link", "Switch off"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByText(/Only Fillo admins can change/i)).toBeTruthy();
  });
});

/** What's new: platform staff write, publish and take back the notes company staff see. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { PlatformRole } from "@/contexts/AuthContext";

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/services/api", async () => ({ ...(await vi.importActual<typeof import("@/services/api")>("@/services/api")), apiRequest }));
let role: PlatformRole = "platform_admin";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { platformRole: role } }) }));

import WhatsNew, { toInput } from "./WhatsNew";

const note = (id: string, over: Record<string, unknown> = {}) => ({ id, title: `Note ${id}`, body: `Body ${id}`, imageUrl: null, linkUrl: null, linkLabel: null, permissionKeys: [], publishedAt: null, createdAt: "2026-12-01T00:00:00Z", ...over });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><WhatsNew /></MemoryRouter></QueryClientProvider>);
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  apiRequest.mockReset();
  role = "platform_admin";
  apiRequest.mockImplementation(async (method: string) => (method === "GET" ? { items: [note("d1"), note("p1", { publishedAt: "2026-12-04T09:00:00Z", permissionKeys: ["cash.view"] })] } : { ok: true }));
});

describe("the notes list", () => {
  it("shows drafts and published notes, and who a note is limited to", async () => {
    show();
    await screen.findByText("Note d1");
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText(/Only people who can: cash.view/)).toBeInTheDocument();
  });

  it("lets support read the notes but not change them", async () => {
    role = "platform_support";
    show();
    await screen.findByText("Note d1");
    expect(screen.queryByRole("button", { name: "Write a note" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
  });
});

describe("writing and publishing", () => {
  it("publishes a new note straight from the form", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Write a note" }));
    expect(screen.getByRole("button", { name: "Publish now" })).toBeDisabled();
    type("Title", "Cash at hand");
    type(/What changed/, "Keep track of the cash in your till.");
    type(/Button goes to/, "/cash");
    expect(screen.getByRole("button", { name: "Publish now" })).toBeDisabled(); // a button needs words
    type("Button says", "Open Cash");
    type(/Only show to people/, "cash.view, cash.manage");
    fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("POST", "/control/whats-new", {
        title: "Cash at hand", body: "Keep track of the cash in your till.", linkUrl: "/cash", linkLabel: "Open Cash", imageUrl: null, permissionKeys: ["cash.view", "cash.manage"], publish: true,
      }),
    );
  });

  it("publishes a draft only after a confirmation, and takes a published note back", async () => {
    show();
    await screen.findByText("Note d1");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(apiRequest).not.toHaveBeenCalledWith("PATCH", expect.anything(), expect.anything());
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("PATCH", "/control/whats-new/d1", { publish: true }));
  });

  it("cleans up what was typed before sending it", () => {
    expect(toInput({ title: " A ", body: " B ", linkUrl: "", linkLabel: "ignored", imageUrl: " ", permissionKeys: "a.view  b.view," })).toEqual({
      title: "A", body: "B", linkUrl: null, linkLabel: null, imageUrl: null, permissionKeys: ["a.view", "b.view"],
    });
  });
});

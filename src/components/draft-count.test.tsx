import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/services/api", async () => ({ ...(await vi.importActual<typeof import("@/services/api")>("@/services/api")), apiRequest }));

import { DraftCount } from "./AppSidebar";

const note = (id: string, publishedAt: string | null) => ({ id, title: id, body: "x", imageUrl: null, linkUrl: null, linkLabel: null, permissionKeys: [], publishedAt, createdAt: "2026-12-01T00:00:00Z" });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><DraftCount /></QueryClientProvider>);

beforeEach(() => apiRequest.mockReset());

describe("the What's new draft count", () => {
  it("counts only notes not yet published", async () => {
    apiRequest.mockResolvedValue({ items: [note("a", null), note("b", null), note("c", "2026-12-04T09:00:00Z")] });
    show();
    expect(await screen.findByLabelText("2 notes waiting to be published")).toHaveTextContent("2");
  });

  it("shows nothing when every note is out", async () => {
    apiRequest.mockResolvedValue({ items: [note("c", "2026-12-04T09:00:00Z")] });
    const { container } = show();
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });
});

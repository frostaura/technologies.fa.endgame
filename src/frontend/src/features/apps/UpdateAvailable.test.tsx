import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppDetail } from "@/store/types";
import { json, problem, renderWithStore, stubApi } from "@/test/harness";
import { UpdateAvailable } from "./UpdateAvailable";

const APP = {
  id: "a1",
  name: "Ledger web",
  update: { services: [{ service: "identity", builtWith: "1.0", current: "1.1", changes: ["A passkey can be added from a second device."] }] },
} as unknown as AppDetail;
const RUN = { id: "r1", kind: "factory", title: "Rebuild: on the newest Sign-in", scope: "acme/tools/ledger/web", status: "queued" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Update available (v17: hosted-app rebuilds)", () => {
  it("says which service moved on and what changed, and draws nothing when none did", () => {
    renderWithStore(<UpdateAvailable app={APP} canRebuild />);
    expect(screen.getByText("Update available")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sign-in has a new version" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "What changed" }).textContent).toBe("Sign-in: A passkey can be added from a second device.");
    expect(screen.getByText(/It is never rebuilt by itself\./)).toBeTruthy();
    cleanup();
    renderWithStore(<UpdateAvailable app={{ ...APP, update: null }} canRebuild />);
    expect(screen.queryByTestId("update-available")).toBeNull();
  });

  it("shows the estimate first, starts the rebuild only on confirm, and opens its work", async () => {
    const api = stubApi({ "POST /api/apps/a1/rebuild/estimate": json({ credits: 12, basis: "Like the last change." }), "POST /api/apps/a1/rebuild": json(RUN, 201) });
    renderWithStore(<UpdateAvailable app={APP} canRebuild />);
    fireEvent.click(screen.getByRole("button", { name: "Rebuild with the update" }));
    expect(await screen.findByText("Rebuild Ledger web? Estimated 12 credits")).toBeTruthy();
    expect(api.calls.some((c) => c.path === "/api/apps/a1/rebuild")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Rebuild it" }));
    await waitFor(() => expect(api.calls.some((c) => c.method === "POST" && c.path === "/api/apps/a1/rebuild")).toBe(true));
  });

  it("says plainly when the rebuild was refused, and below Builder offers none", async () => {
    stubApi({ "POST /api/apps/a1/rebuild/estimate": json({ credits: 12, basis: "b" }), "POST /api/apps/a1/rebuild": problem(409, "This app is already being worked on") });
    renderWithStore(<UpdateAvailable app={APP} canRebuild />);
    fireEvent.click(screen.getByRole("button", { name: "Rebuild with the update" }));
    fireEvent.click(await screen.findByRole("button", { name: "Rebuild it" }));
    expect((await screen.findByText(/The rebuild was not started/)).getAttribute("role")).toBe("alert");
    cleanup();
    renderWithStore(<UpdateAvailable app={APP} canRebuild={false} />);
    expect(screen.getByText("A Builder or above rebuilds it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rebuild with the update" })).toBeNull();
  });
});

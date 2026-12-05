import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationCapabilities, Tree } from "@/store/types";
import { FakeEventSource, ME, json, problem, renderWithStore, stubApi } from "@/test/harness";
import { ConversationDock } from "../home/ConversationDock";
import { formatBytes, limitsSentence, refusalFor } from "./attachments";
import { contentsOf, suggestedPrompts, targetsOf } from "./scopeModel";

const WORKER = { id: "e1", name: "Kasper", role: "Software engineer", kind: "employee" as const, activity: null, status: "idle" as const, idle: true, standing: null, briefedBy: null };
const APP = { id: "app1", slug: "booking", name: "Court booking", health: "down" as const, running: "awake" as const, access: "private" as const, sharedWith: 0, visitsToday: 4, lastVisitAt: null, spend: { monthCredits: 42 }, workers: [WORKER] };
const TREE: Tree = {
  generatedAt: "2026-11-27T10:00:00Z",
  viewerRole: "owner",
  organisation: { id: "o1", slug: "acme", name: "Acme", summary: null, spend: { monthCredits: 50 }, workers: [] },
  divisions: [
    {
      id: "d1",
      slug: "ops",
      name: "Operations",
      spend: { monthCredits: 50 },
      workers: [],
      projects: [{ id: "p1", slug: "courts", name: "Courts", stage: "live", ideaId: null, note: null, progress: null, spend: { monthCredits: 42 }, workers: [], apps: [APP] }],
    },
  ],
  needsYou: [{ kind: "idle", id: "n1", employeeId: "e1", title: "Kasper has had no work", detail: null }],
};

const LIMITS = { maxFiles: 10, maxFileBytes: 10 * 1024 * 1024, maxMessageBytes: 25 * 1024 * 1024, images: false, extensions: [".png", ".pdf", ".txt", ".md", ".csv"] };

const CAPS: ConversationCapabilities = {
  scope: "acme",
  answerer: { kind: "assistant", name: null, role: null, employeeId: null, tier: "chat" },
  tools: ["read_organisation", "start_idea", "change_app", "adjust_setting"],
  asks: ["start_idea", "change_app", "adjust_setting"],
  actions: ["start_idea", "change_app", "adjust_setting"],
  skills: [{ name: "write-a-screen", trigger: "Writing or changing a page in an app.", usedBy: "builders" }],
  services: [
    { id: "identity", detail: "4 people have accounts in the apps here" },
    { id: "secrets", detail: "2 secrets set here" },
  ],
  apps: 1,
  webSearch: { available: false, rule: "may", setAtPath: null },
  assistants: [{ id: "k1", name: "Claude on my laptop", role: "builder", prefix: "eg_ab", lastUsedAt: null }],
  narrowing: { noWebSearch: false, answerOnly: true },
  attachments: LIMITS,
};

const RUN = { id: "r1", kind: "conversation", title: "", scope: "acme", status: "running", startedAt: "", finishedAt: null, lastSeq: 0, ideaId: null, estimateCredits: null, spentCredits: 0 };

let stub: ReturnType<typeof stubApi>;
beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
  stub = stubApi({
    "GET /api/me": json(ME),
    "GET /api/tree": json(TREE),
    "GET /api/conversations": json({ scope: "acme", conversationId: null, employeeId: null, messages: [], turns: [] }),
    "GET /api/conversations/capabilities": json(CAPS),
    "POST /api/conversations/estimate": json({ credits: 0.5, ceiling: 1.4, basis: "" }),
    "POST /api/conversations": json(RUN, 201),
    "POST /api/conversations/attachments": json({ id: "f1", name: "rules.md", contentType: "text/plain", kind: "text", bytes: 12, pages: null, characters: 12, runId: null }, 201),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ORG = { scope: "acme", kind: "organisation" as const, trail: ["Acme"] };

async function box() {
  const input = (await screen.findByLabelText("Message Acme")) as HTMLTextAreaElement;
  await waitFor(() => expect(screen.getByTestId("message-estimate").textContent).toContain("at most"));
  return input;
}

describe("the composer", () => {
  it("keeps the tools still under a tap that first enters it, so the tool's click lands (the controls sweep)", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    await box();
    const cost = screen.getByTestId("message-estimate");
    // Out of use, a window with little height hides the cost line.
    expect(cost.className).toMatch(/low:hidden/);
    const tool = await screen.findByRole("button", { name: "Actions" });
    let hiddenAtClick: boolean | null = null;
    tool.addEventListener("click", () => (hiddenAtClick = /low:hidden/.test(cost.className)), { capture: true });
    await act(async () => {
      fireEvent.pointerDown(tool);
      tool.focus();
      await Promise.resolve();
      fireEvent.pointerUp(tool);
      fireEvent.click(tool);
    });
    // The line did not appear (and move the tools) between the focus change and the click; it shows once in use.
    expect(hiddenAtClick).toBe(true);
    await waitFor(() => expect(cost.className).not.toMatch(/low:hidden/));
  });

  it("sends on Enter, keeps a new line on Shift+Enter", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    fireEvent.change(input, { target: { value: "First line" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(stub.calls.some((c) => c.method === "POST" && c.path === "/api/conversations")).toBe(false);
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(stub.calls.find((c) => c.method === "POST" && c.path === "/api/conversations")?.body).toMatchObject({ scope: "acme", message: "First line" }));
    expect(input.value).toBe("");
  });

  it("takes the tool's \"/\" or \"@\" out of the box again when its menu closes with nothing chosen (conversation 19)", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    fireEvent.change(input, { target: { value: "Hello", selectionStart: 5 } });
    const actions = screen.getByRole("button", { name: "Actions" });
    fireEvent.click(actions);
    expect(actions.getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("Hello");
    expect(actions.getAttribute("aria-pressed")).toBe("false");
  });

  it("offers the actions it can take here under /, and puts the chosen one's words in the box", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    fireEvent.change(input, { target: { value: "/", selectionStart: 1 } });
    const menu = await screen.findByRole("listbox", { name: "Actions" });
    expect([...menu.querySelectorAll("[role=option]")].map((o) => o.querySelector("span span")?.textContent)).toEqual(["Start an idea", "Change an app", "Change a setting", "Propose a hire"]);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toBe("Change the app ");
  });

  it("sends a narrowing with the one message it was set for, and never again", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    fireEvent.click(screen.getByRole("button", { name: "What it can use here" }));
    expect(screen.getByText("Claude on my laptop")).toBeTruthy();
    expect(screen.getByText("2 secrets set here")).toBeTruthy();
    expect(screen.getByText("It answers from what Endgame holds here; it does not search the web.")).toBeTruthy();
    expect(screen.queryByText("Don’t search the web")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: /Answer only/ }));
    // Empty, Send is off and says why.
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).title).toBe("Type a message first");
    fireEvent.change(input, { target: { value: "How is it going?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(stub.calls.filter((c) => c.method === "POST" && c.path === "/api/conversations")).toHaveLength(1));
    expect(stub.calls.find((c) => c.path === "/api/conversations" && c.method === "POST")?.body).toMatchObject({ narrow: { answerOnly: true } });
    expect(screen.queryByText("Answer only")).toBeNull();
  });

  it("uploads a file as it is added and sends it by id; refuses an SVG before uploading it", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    const picker = document.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(picker, { target: { files: [new File(["<svg onload=alert(1)>"], "logo.svg", { type: "image/svg+xml" })] } });
    });
    expect(screen.getByRole("alert").textContent).toContain("SVG images are not accepted");
    await act(async () => {
      fireEvent.change(picker, { target: { files: [new File(["# Rules"], "rules.md", { type: "text/markdown" })] } });
    });
    await waitFor(() => expect(document.querySelector("[data-attachment-chip=ready]")).toBeTruthy());
    expect(stub.calls.filter((c) => c.path === "/api/conversations/attachments")).toHaveLength(1);
    fireEvent.change(input, { target: { value: "Read this" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(stub.calls.find((c) => c.path === "/api/conversations" && c.method === "POST")?.body).toMatchObject({ attachmentIds: ["f1"] }));
  });

  it("keeps a menu open with nothing matching, and Escape closes only the menu (findings 26, 29)", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    fireEvent.change(input, { target: { value: "/zzq", selectionStart: 4 } });
    expect(screen.getByText("No action here matches that.")).toBeTruthy();
    const reachedDocument = vi.fn();
    document.addEventListener("keydown", reachedDocument);
    fireEvent.keyDown(input, { key: "Escape" });
    document.removeEventListener("keydown", reachedDocument);
    expect(screen.queryByText("No action here matches that.")).toBeNull();
    // The layer below (a sheet) never hears it.
    expect(reachedDocument).not.toHaveBeenCalled();
  });

  it("holds a send made while a file is still being added, says so, and sends it the moment the file is in (conversation 35)", async () => {
    let land: (() => void) | null = null;
    stub = stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(TREE),
      "GET /api/conversations": json({ scope: "acme", conversationId: null, employeeId: null, messages: [], turns: [] }),
      "GET /api/conversations/capabilities": json(CAPS),
      "POST /api/conversations/estimate": json({ credits: 0.5, ceiling: 1.4, basis: "" }),
      "POST /api/conversations": json(RUN, 201),
      "POST /api/conversations/attachments": () => new Promise<Response>((resolve) => (land = () => resolve(json({ id: "f1", name: "rules.md", contentType: "text/plain", kind: "text", bytes: 12, pages: null, characters: 12, runId: null }, 201)))),
    });
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    const picker = document.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(picker, { target: { files: [new File(["# Rules"], "rules.md", { type: "text/markdown" })] } });
    });
    fireEvent.change(input, { target: { value: "Read this" } });
    fireEvent.keyDown(input, { key: "Enter" });
    // Never swallowed in silence: it says it is held.
    expect(await screen.findByText("It sends as soon as the files are added…")).toBeTruthy();
    expect(stub.calls.find((c) => c.path === "/api/conversations" && c.method === "POST")).toBeUndefined();
    await act(async () => land?.());
    await waitFor(() => expect(stub.calls.find((c) => c.path === "/api/conversations" && c.method === "POST")?.body).toMatchObject({ message: "Read this", attachmentIds: ["f1"] }));
  });

  it("says why Send is off in a quiet line once something is typed, never on an empty composer (assumption 60)", async () => {
    stub = stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(TREE),
      "GET /api/conversations": json({ scope: "acme", conversationId: null, employeeId: null, messages: [], turns: [] }),
      "GET /api/conversations/capabilities": json(CAPS),
      // The cost is still being worked out, and stays so.
      "POST /api/conversations/estimate": () => new Promise<Response>(() => undefined),
    });
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = (await screen.findByLabelText("Message Acme")) as HTMLTextAreaElement;
    // Empty: Send is off and says why only in its tooltip.
    await act(async () => new Promise((r) => setTimeout(r, 450)));
    expect(document.querySelector("[data-send-why]")).toBeNull();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).title).toBe("Type a message first");
    fireEvent.change(input, { target: { value: "How is it going?" } });
    // A moment later — never a flicker for a cost read in a blink — the reason is said under the box, and in the tooltip.
    expect(document.querySelector("[data-send-why]")).toBeNull();
    await waitFor(() => expect(document.querySelector("[data-send-why]")?.textContent).toBe("Working out what it costs first"));
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).title).toBe("Working out what it costs first");
    // Said once: the cost line does not say it again.
    expect(screen.getByTestId("message-estimate").textContent).not.toContain("Working out");
    fireEvent.change(input, { target: { value: "" } });
    expect(document.querySelector("[data-send-why]")).toBeNull();
  });

  it("sends a message that was not sent again IN PLACE: one bubble, its notice gone, never a copy below (conversation 23)", async () => {
    let tries = 0;
    stub = stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(TREE),
      "GET /api/conversations": json({ scope: "acme", conversationId: null, employeeId: null, messages: [], turns: [] }),
      "GET /api/conversations/capabilities": json(CAPS),
      "POST /api/conversations/estimate": json({ credits: 0.5, ceiling: 1.4, basis: "" }),
      "POST /api/conversations": () => ((tries += 1), tries === 1 ? problem(503, "Busy") : json(RUN, 201)),
    });
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    fireEvent.change(input, { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send again" }));
    await waitFor(() => expect(tries).toBe(2));
    await waitFor(() => expect(screen.queryByText(/Not sent/)).toBeNull());
    expect(document.querySelectorAll("[data-own-message]")).toHaveLength(1);
    expect(screen.getAllByText("Hello")).toHaveLength(1);
  });

  it("keeps a refused file as a chip in its error state, its reason on it, beside the others (findings 16–18)", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    await box();
    const picker = document.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(picker, { target: { files: [new File(["MZ"], "setup.exe"), new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" })] } });
    });
    const refused = document.querySelectorAll("[data-attachment-chip=failed]");
    expect(refused).toHaveLength(2);
    expect(screen.getAllByRole("alert").map((a) => a.textContent).join(" ")).toMatch(/not accepted/);
    expect(screen.queryByText("It sends as soon as the files are added…")).toBeNull();
  });

  it("says before sending that an image cannot go to an answerer that reads text only, and never offers a PDF instead", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
    // An employee whose thinking power is build-t2: its only model reads text only.
    const textOnly: ConversationCapabilities = { ...CAPS, answerer: { kind: "employee", name: "Glen", role: "Software engineer", employeeId: "e-glen", tier: "build-t2" } };
    stub = stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(TREE),
      "GET /api/conversations": json({ scope: "acme", conversationId: null, employeeId: null, messages: [], turns: [] }),
      "GET /api/conversations/capabilities": json(textOnly),
      "POST /api/conversations/estimate": json({ credits: 0.5, ceiling: 1.4, basis: "" }),
      "POST /api/conversations/attachments": json({ id: "f2", name: "shot.png", contentType: "image/png", kind: "image", bytes: 70, pages: null, characters: null, runId: null }, 201),
    });
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    await box();
    const picker = document.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(picker, { target: { files: [new File([new Uint8Array([137, 80, 78, 71])], "shot.png", { type: "image/png" })] } });
    });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Glen reads text only"));
    const said = screen.getByRole("alert").textContent ?? "";
    // A PDF is read for its words alone, so a picture inside one would not be seen: it is not offered as a way round.
    expect(said).toContain("a picture inside a PDF is not seen either");
    expect(said).not.toContain("put it in a PDF");
    const send = screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    // Off, it says why: the refusal itself, as its tooltip.
    expect(send.title).toContain("Glen reads text only");
  });

  it("lets a picture go to an answerer one of whose models can look at it", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
    const sees: ConversationCapabilities = { ...CAPS, attachments: { ...LIMITS, images: true } };
    stub = stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(TREE),
      "GET /api/conversations": json({ scope: "acme", conversationId: null, employeeId: null, messages: [], turns: [] }),
      "GET /api/conversations/capabilities": json(sees),
      "POST /api/conversations/estimate": json({ credits: 0.5, ceiling: 1.4, basis: "" }),
      "POST /api/conversations/attachments": json({ id: "f3", name: "shot.png", contentType: "image/png", kind: "image", bytes: 70, pages: null, characters: null, runId: null }, 201),
      "POST /api/conversations": json({ id: "r1" }, 201),
    });
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    const picker = document.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(picker, { target: { files: [new File([new Uint8Array([137, 80, 78, 71])], "shot.png", { type: "image/png" })] } });
    });
    await waitFor(() => expect(document.querySelector("[data-attachment-chip=ready]")).toBeTruthy());
    expect(screen.queryByText(/reads text only/)).toBeNull();
    fireEvent.change(input, { target: { value: "What is this?" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false));
  });
});

describe("the limits, said before anyone tries", () => {
  it("refuses what the control plane would, in the same words", () => {
    expect(refusalFor({ name: "a.svg", size: 10 }, LIMITS, [])).toMatch(/SVG images are not accepted/);
    expect(refusalFor({ name: "a.exe", size: 10 }, LIMITS, [])).toMatch(/this kind of file is not accepted/);
    expect(refusalFor({ name: "a.txt", size: 0 }, LIMITS, [])).toMatch(/is empty/);
    expect(refusalFor({ name: "a.pdf", size: 11 * 1024 * 1024 }, LIMITS, [])).toMatch(/at most 10 MB/);
    const held = Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, name: "x.txt", bytes: 1, kind: null, state: "ready" as const, attachment: null, problem: null, preview: null }));
    expect(refusalFor({ name: "b.txt", size: 1 }, LIMITS, held)).toMatch(/at most 10 files/);
    const big = [0, 1, 2].map((i) => ({ key: `b${i}`, name: "x.pdf", bytes: 9 * 1024 * 1024, kind: "pdf" as const, state: "ready" as const, attachment: null, problem: null, preview: null }));
    expect(refusalFor({ name: "c.pdf", size: 1024 * 1024 }, LIMITS, big)).toMatch(/at most 25 MB/);
    expect(refusalFor({ name: "ok.md", size: 10 }, LIMITS, [])).toBeNull();
    expect(formatBytes(830 * 1024)).toBe("830 KB");
    expect(limitsSentence(LIMITS)).toBe("Up to 10 files, 10 MB each and 25 MB in all: images, PDFs and text files. Whoever answers here reads text only, so images cannot be sent.");
  });
});

describe("what the conversation reads from the tree", () => {
  it("suggests from what is really there: an app that is down, what waits, what costs", () => {
    expect(suggestedPrompts(TREE, ORG)).toEqual(["Why is Court booking down, and what would fix it?", "One thing waits for me. Which comes first?", "Why has Court booking cost 42 credits this month?"]);
  });

  it("suggests what an organisation with nothing in it can do first (conversation 13)", () => {
    const empty: Tree = { ...TREE, divisions: [], needsYou: [] };
    expect(suggestedPrompts(empty, ORG)).toEqual(["What could Acme build first?", "How should Acme be divided into divisions?", "What does researching an idea cost, and how long does it take?"]);
  });

  it("lists the employees and apps beneath a level for @, never the one already addressed", () => {
    const targets = targetsOf(contentsOf(TREE, "acme"), { scope: "acme" });
    expect(targets.map((t) => [t.kind, t.label, t.scope])).toEqual([
      ["employee", "Kasper", "acme/ops/courts/booking"],
      ["app", "Court booking", "acme/ops/courts/booking"],
    ]);
    expect(targetsOf(contentsOf(TREE, "acme"), { scope: "acme", employeeId: "e1" }).map((t) => t.label)).toEqual(["Court booking"]);
  });
});

describe("the work under way here (console-desktop 23; conversation #1: a count in the header, not a band)", () => {
  it("says only the work at the pane's own level and beneath it, never someone's elsewhere", async () => {
    const busy = { ...WORKER, activity: "Building: the waitlist", status: "working" as const, idle: false };
    const elsewhere = { ...WORKER, id: "e9", name: "Wren", role: "Market researcher", activity: "Researching: an idea", status: "working" as const, idle: false };
    const tree: Tree = { ...TREE, organisation: { ...(TREE.organisation as NonNullable<Tree["organisation"]>), workers: [elsewhere] }, divisions: TREE.divisions.map((d) => ({ ...d, projects: d.projects.map((p) => ({ ...p, apps: p.apps.map((a) => ({ ...a, workers: [busy] })) })) })) };
    renderWithStore(<ConversationDock tree={tree} selection={{ scope: "acme/ops/courts/booking", kind: "app", trail: ["Acme", "Operations", "Courts", "Court booking"] }} />);
    const count = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-busy-count]");
      if (!el) throw new Error("no count");
      return el;
    });
    expect(count.textContent).toMatch(/1 at work/);
    expect(count.title).toMatch(/Kasper/);
    expect(count.title).not.toMatch(/Wren/);
    expect(document.querySelector("[data-also-happening]")).toBeNull();
  });
});

describe("sending it to someone with @ (conversation #24)", () => {
  it("keeps the page and the name: an @Kasper in the words, 'Sending to Kasper' above them, and the message routed on send", async () => {
    const before = window.location.href;
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    fireEvent.change(input, { target: { value: "Please ask @Ka", selectionStart: 14 } });
    const option = await screen.findByRole("option", { name: /Kasper/ });
    fireEvent.click(option);
    await waitFor(() => expect(input.value).toBe("Please ask @Kasper "));
    expect(document.querySelector("[data-sending-to]")?.textContent).toMatch(/^Sending to.*Kasper/);
    // Nothing moved yet: the page and the pane are where they were.
    expect(window.location.href).toBe(before);
    expect(screen.getByRole("heading", { name: "Talking to Acme" })).toBeTruthy();
    fireEvent.change(input, { target: { value: "Please ask @Kasper what is next?" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(stub.calls.some((c) => c.method === "POST" && c.path === "/api/conversations")).toBe(true));
    const sent = stub.calls.find((c) => c.method === "POST" && c.path === "/api/conversations")?.body as { employeeId?: string; scope: string; message: string };
    expect(sent.employeeId).toBe("e1");
    expect(sent.message).toBe("Please ask @Kasper what is next?");
    // The pane follows the message to Kasper's conversation; the page stays.
    expect(await screen.findByRole("heading", { name: /Talking to Kasper/ })).toBeTruthy();
    expect(window.location.href).toBe(before);
  });

  it("drops the address when its @Name is taken out of the words", async () => {
    renderWithStore(<ConversationDock tree={TREE} selection={ORG} />);
    const input = await box();
    fireEvent.change(input, { target: { value: "@Ka", selectionStart: 3 } });
    fireEvent.click(await screen.findByRole("option", { name: /Kasper/ }));
    await waitFor(() => expect(document.querySelector("[data-sending-to]")).toBeTruthy());
    fireEvent.change(input, { target: { value: "never mind" } });
    expect(document.querySelector("[data-sending-to]")).toBeNull();
  });
});

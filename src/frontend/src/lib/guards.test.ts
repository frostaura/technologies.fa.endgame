import { describe, expect, it } from "vitest";
import {
  accessTokensGuard,
  askAnswerGuard,
  askEstimateGuard,
  dashboardGuard,
  membersGuard,
  notificationsGuard,
  operatorEntryGuard,
  operatorOrganisationsGuard,
  operatorTopUpsGuard,
  pricingGuard,
  provisionedGuard,
  runGuard,
  suggestionsGuard,
  topUpRequestsGuard,
  versionsGuard,
} from "@/store/guards";
import { ASK_ANSWER, ASK_ESTIMATE, MEMBERS, NOTIFICATIONS, OPERATOR_ORGS, OPERATOR_TOP_UPS, PRICING, SAVED, SUGGESTIONS, TOKENS, TOP_UP_REQUESTS, VERSIONS } from "@/test/breadth";
import { appGuard, autonomyGuard, creditsGuard, employeeDetailGuard, hireGuard, memoryChangesGuard, memoryGuard, ontologyGuard, treeGuard } from "@/store/guards";
import { MEMORY, MEMORY_CHANGES, ONTOLOGY, autonomyFixture, employeeDetailFixture, hireFixture } from "@/test/fixtures";
import { arr, check, either, nullable, num, obj, oneOf, str, withDefault } from "./guards";

describe("guards", () => {
  it("names the path that was wrong", () => {
    const g = obj<{ a: { b: number[] } }>({ a: obj({ b: arr(num) }) });
    expect(check(g, { a: { b: [1, "x"] } })).toEqual({ ok: false, problem: 'a.b[1] should be a number, but was "x"' });
    expect(check(g, { a: { b: [1, 2] } })).toMatchObject({ ok: true });
  });

  it("keeps fields it does not know, fills defaults for fields an older stack does not send, and reads null as null", () => {
    const g = obj<{ a: string; b: number; c: string | null }>({ a: str, b: withDefault(num, 7), c: nullable(str) });
    expect(check(g, { a: "x", extra: true })).toEqual({ ok: true, value: { a: "x", b: 7, c: null, extra: true } });
  });

  it("accepts either of two shapes, and refuses a value outside a vocabulary", () => {
    expect(check(either(num, str), "x")).toMatchObject({ ok: true, value: "x" });
    expect(check(oneOf(["a", "b"] as const), "c")).toMatchObject({ ok: false });
  });
});

describe("endpoint guards against the control plane's real shapes", () => {
  it("read the workforce, memory, hires, autonomy and ontology answers", () => {
    for (const [guard, value] of [
      [employeeDetailGuard, employeeDetailFixture()],
      [memoryGuard, MEMORY],
      [memoryChangesGuard, MEMORY_CHANGES],
      [hireGuard, hireFixture()],
      [autonomyGuard, autonomyFixture()],
      [ontologyGuard, ONTOLOGY],
    ] as const) {
      expect(check(guard as never, value)).toMatchObject({ ok: true });
    }
  });

  it("read a tree from an older control plane whose workers carry five fields, and leave out an unknown need", () => {
    const tree = { generatedAt: "t", viewerRole: "owner", organisation: { id: "o", slug: "o", name: "O", summary: null, spend: { monthCredits: 0 }, workers: [{ id: "w", name: "W", role: "R", kind: "employee", activity: "Building" }] }, divisions: [], needsYou: [{ kind: "party", id: "x" }] };
    const r = check(treeGuard, tree);
    expect(r.ok && r.value.organisation?.workers[0]).toMatchObject({ status: "working", idle: false, standing: null });
    expect(r.ok && r.value.needsYou).toEqual([]);
  });

  it("refuse a credits answer whose budgets are not a list, and an app with no health", () => {
    expect(check(creditsGuard, { scope: "o", balance: 1, month: { spent: 0, ai: 0, hosting: 0 }, monthsLeftAtPace: null, budgets: {}, estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [] })).toMatchObject({ ok: false, problem: expect.stringContaining("budgets") });
    expect(check(appGuard, { id: "a" })).toMatchObject({ ok: false });
  });
});

describe("the breadth endpoints' guards", () => {
  it.each([
    ["notifications", notificationsGuard, NOTIFICATIONS],
    ["versions", versionsGuard, VERSIONS],
    ["an ask estimate", askEstimateGuard, ASK_ESTIMATE],
    ["an answer", askAnswerGuard, ASK_ANSWER],
    ["the dashboard", dashboardGuard, [SAVED, { ...SAVED, id: "q2", chart: null, error: "relation \"bookings\" does not exist" }]],
    ["members", membersGuard, MEMBERS],
    ["tokens", accessTokensGuard, TOKENS],
    ["suggestions", suggestionsGuard, SUGGESTIONS],
    ["top-up requests", topUpRequestsGuard, TOP_UP_REQUESTS],
    ["every organisation", operatorOrganisationsGuard, OPERATOR_ORGS],
    ["top-ups", operatorTopUpsGuard, OPERATOR_TOP_UPS],
    ["the prices", pricingGuard, PRICING],
    ["an entry", operatorEntryGuard, { organisationId: "o1", organisation: "acme", role: "admin", enteredAt: "2026-11-25T02:00:00Z", logged: "operator_actions: organisation.entered, readable by the Owner" }],
    ["a provisioned organisation", provisionedGuard, { id: "o2", slug: "beta", name: "Beta", ownerEmail: "b@example.test", ownerInvitationCode: "code", invitationExpiresAt: "2026-12-09T00:00:00Z", invitationEmailed: false, nameCheck: { slug: "beta", source: "built-in", note: null } }],
  ])("read %s as the control plane sends it", (_name, guard, value) => {
    expect(check(guard as never, value)).toMatchObject({ ok: true });
  });

  it("refuse an answer whose chart has no kind, naming the field", () => {
    expect(check(askAnswerGuard, { ...ASK_ANSWER, chart: { x: "day" } })).toMatchObject({ ok: false, problem: expect.stringContaining("chart.kind") });
  });

  it("read a suggest run, a run kind the factory added", () => {
    expect(check(runGuard, { id: "r", kind: "suggest", title: "Ideas", scope: "acme", status: "queued", startedAt: "t", finishedAt: null, ideaId: null, estimateCredits: 80 })).toMatchObject({ ok: true });
  });
});

describe("a memory entry's gist (real-stack review 6, #10)", () => {
  it("reads a gist the control plane sends, and an entry from an older one without it", () => {
    const withGist = check(memoryGuard, [{ ...MEMORY[0], gist: "Courts are sold in minutes" }]);
    expect(withGist.ok && withGist.value[0]?.gist).toBe("Courts are sold in minutes");
    expect(check(memoryGuard, MEMORY)).toMatchObject({ ok: true });
  });
});

/**
 * The one made-up organisation every alternative interface plays on, so the concepts can be
 * compared on the same facts: a small business run by people who have never built software.
 *
 * It is sample data for the concepts on `#/alternatives` and nothing else. It describes what
 * Endgame can do — the cascade, ideas researched to a verdict, the factory, employees, credits,
 * keys, sharing — in the words a non-technical owner would use, and never names infrastructure
 * (rule 12: normal mode names no containers, stacks or repositories).
 */

export type AppState = "live" | "asleep" | "building" | "idea";

export interface App {
  id: string;
  name: string;
  /** What it does, in one plain sentence. */
  does: string;
  state: AppState;
  /** Who can open it. Going public is always a person's act, never an agent's. */
  audience: "private" | "shared" | "public";
  visitsToday: number;
  creditsThisMonth: number;
}

export interface Person {
  name: string;
  job: string;
  /** What they are doing right now, as one sentence. */
  doing: string;
}

export interface Division {
  id: string;
  name: string;
  /** The monthly credit limit this division may spend; its apps and people share it. */
  limit: number;
  spent: number;
  apps: App[];
  people: Person[];
  /** Rules set at this level; everything else is inherited from the organisation. */
  rules: Rule[];
}

export interface Rule {
  label: string;
  value: string;
}

export interface Organisation {
  name: string;
  balance: number;
  monthlyLimit: number;
  spentThisMonth: number;
  rules: Rule[];
  divisions: Division[];
}

/** Something waiting on a person: the only things the owner must ever act on. */
export interface Decision {
  id: string;
  kind: "verdict" | "try" | "budget" | "key" | "public";
  /** Where it sits in the tree, as words. */
  where: string;
  title: string;
  /** Why it is waiting on you, in one or two plain sentences. */
  why: string;
  yes: string;
  no: string;
  /** What happens once you say yes, said back to you. */
  afterYes: string;
  afterNo: string;
}

export interface Happening {
  who: string;
  what: string;
  when: string;
}

export const WORLD: Organisation = {
  name: "Juniper & Co.",
  balance: 420,
  monthlyLimit: 600,
  spentThisMonth: 184,
  rules: [
    { label: "Who can see everything", value: "You and Sam" },
    { label: "Monthly limit", value: "600 credits" },
    { label: "Work may start without asking", value: "Up to 25 credits" },
    { label: "Card-payment key", value: "Not added yet" },
  ],
  divisions: [
    {
      id: "bakery",
      name: "The bakery",
      limit: 350,
      spent: 121,
      rules: [{ label: "Work may start without asking", value: "Up to 40 credits" }],
      people: [
        { name: "Ada", job: "Builds and fixes the bakery's apps", doing: "Tidying the order form's delivery times" },
        { name: "Theo", job: "Researches new ideas before anything is built", doing: "Finished researching the loyalty card" },
      ],
      apps: [
        { id: "orders", name: "Order desk", does: "Customers order bread for collection or delivery.", state: "live", audience: "shared", visitsToday: 63, creditsThisMonth: 48 },
        { id: "rota", name: "Shift rota", does: "Staff see and swap their shifts.", state: "asleep", audience: "private", visitsToday: 0, creditsThisMonth: 9 },
        { id: "loyalty", name: "Loyalty card", does: "Every tenth loaf free, without a paper card.", state: "idea", audience: "private", visitsToday: 0, creditsThisMonth: 12 },
      ],
    },
    {
      id: "community",
      name: "Community",
      limit: 150,
      spent: 123,
      rules: [{ label: "Who can see everything", value: "You, Sam and Priya" }],
      people: [{ name: "Mira", job: "Builds the community's apps", doing: "Building class bookings: part 4 of 6" }],
      apps: [
        { id: "classes", name: "Class bookings", does: "Book a seat at a Saturday baking class.", state: "building", audience: "private", visitsToday: 0, creditsThisMonth: 71 },
        { id: "news", name: "Neighbourhood news", does: "A weekly page of what is on near the shop.", state: "live", audience: "public", visitsToday: 211, creditsThisMonth: 34 },
      ],
    },
  ],
};

export const DECISIONS: Decision[] = [
  {
    id: "verdict-loyalty",
    kind: "verdict",
    where: "The bakery",
    title: "The loyalty card is worth building — a small version",
    why: "Theo read 14 sources. Paper cards get lost and two nearby shops already went digital, so customers expect it. Building it should take about 38 credits.",
    yes: "Build it",
    no: "Drop it",
    afterYes: "Ada starts on the loyalty card now. You will see it here when it is ready to try.",
    afterNo: "Dropped. Theo keeps the research in case you change your mind.",
  },
  {
    id: "try-classes",
    kind: "try",
    where: "Community",
    title: "Class bookings is ready for you to try",
    why: "Mira finished it. Only you can see it until you decide who else may.",
    yes: "Open it",
    no: "Ask for a change",
    afterYes: "Opened in a new tab. Nobody else can see it yet.",
    afterNo: "Tell Mira what to change in your own words; she will show you the new version.",
  },
  {
    id: "budget-community",
    kind: "budget",
    where: "Community",
    title: "Community has used 82% of this month's limit",
    why: "Building class bookings cost more than planned. At this pace it runs out in 5 days and work would pause.",
    yes: "Add 50 credits this month",
    no: "Keep the limit",
    afterYes: "Community can now spend 200 this month. Nothing paused.",
    afterNo: "Kept at 150. Work pauses at the limit and tells you, never goes over.",
  },
  {
    id: "key-orders",
    kind: "key",
    where: "The bakery · Order desk",
    title: "Order desk needs your card-payment key to take payments",
    why: "Customers can order but not pay online. The key stays locked away: nobody, including the team, can read it back.",
    yes: "Add the key",
    no: "Not now",
    afterYes: "Key saved and locked. Order desk can take card payments from its next visit.",
    afterNo: "Order desk keeps taking orders to pay at the counter.",
  },
  {
    id: "public-orders",
    kind: "public",
    where: "The bakery · Order desk",
    title: "Let anyone order, not only invited customers?",
    why: "Today only the 40 customers you invited can use Order desk. Opening it lets anyone with the address in. Only a person can do this; the team never will.",
    yes: "Open to everyone",
    no: "Keep it invite-only",
    afterYes: "Order desk is open to everyone. You can close it again at any time.",
    afterNo: "Still invite-only.",
  },
];

export const HAPPENINGS: Happening[] = [
  { who: "Mira", what: "finished part 4 of 6 of class bookings", when: "12 min ago" },
  { who: "Ada", what: "fixed delivery times on the order form", when: "1 h ago" },
  { who: "Theo", what: "finished researching the loyalty card", when: "this morning" },
  { who: "Neighbourhood news", what: "had its busiest Saturday: 211 visits", when: "yesterday" },
];

/** Every app in the organisation, with the division it lives in. */
export function allApps(org: Organisation = WORLD): Array<App & { division: string }> {
  return org.divisions.flatMap((d) => d.apps.map((a) => ({ ...a, division: d.name })));
}

/** What applies at a division: its own rules over the organisation's, each saying where it comes from. */
export function rulesAt(division: Division, org: Organisation = WORLD): Array<Rule & { from: string }> {
  const own = new Map(division.rules.map((r) => [r.label, r]));
  return org.rules.map((r) => {
    const here = own.get(r.label);
    return here ? { ...here, from: division.name } : { ...r, from: org.name };
  });
}

/** A whole percentage, 0–100, of what has been used. */
export function used(spent: number, limit: number): number {
  if (limit <= 0) return 100;
  return Math.min(100, Math.round((100 * spent) / limit));
}

export const STATE_WORDS: Record<AppState, string> = {
  live: "Open and running",
  asleep: "Resting — wakes on the next visit",
  building: "Being built",
  idea: "An idea, researched",
};

export const AUDIENCE_WORDS: Record<App["audience"], string> = {
  private: "Only you",
  shared: "People you invite",
  public: "Anyone",
};

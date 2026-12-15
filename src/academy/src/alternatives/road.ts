/**
 * "One step at a time": the road from a business name to an app its customers use, as plain data
 * and one pure reducer, so the concept's order and its refusals are tested apart from its look.
 */

export const STOPS = [
  { id: "name", label: "Name your business", why: "Everything you build lives under it, and everything you set here — who can see what, what may be spent — applies to all of it." },
  { id: "idea", label: "Say what you want", why: "In your own words. No forms, no technical choices: the team asks if it needs to know more." },
  { id: "price", label: "See the price first", why: "Nothing is spent before you have seen what it will cost. Research is cheap; building is only ever started by you." },
  { id: "research", label: "Let it be researched", why: "Before anything is built, the idea is checked: who else does this, whether people want it, and whether it is something Endgame will build at all." },
  { id: "decide", label: "Decide", why: "The research ends in a plain recommendation. You can follow it, change the idea, or drop it." },
  { id: "build", label: "Watch it being built", why: "The team builds it piece by piece and checks each piece. If a piece fails, fixing it is not charged to you." },
  { id: "try", label: "Try it yourself", why: "At first, only you can open it. Nobody else sees it until you say so." },
  { id: "invite", label: "Invite people", why: "Give it to the people you choose — staff, a few customers — before anyone else." },
  { id: "public", label: "Open it to everyone (optional)", why: "Only a person can do this, never the team. You can close it again at any time." },
] as const;

export type StopId = (typeof STOPS)[number]["id"];

export interface RoadState {
  at: number;
  business: string;
  idea: string;
  invited: string[];
  isPublic: boolean;
  dropped: boolean;
  /** A message to show at the current stop, when the last action was refused. */
  refusal: string | null;
}

export const START: RoadState = { at: 0, business: "", idea: "", invited: [], isPublic: false, dropped: false, refusal: null };

export type RoadAction =
  | { type: "name"; business: string }
  | { type: "idea"; idea: string }
  | { type: "continue" }
  | { type: "drop" }
  | { type: "invite"; email: string }
  | { type: "public"; confirmed: boolean }
  | { type: "restart" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function stopAt(state: RoadState): StopId {
  return STOPS[Math.min(state.at, STOPS.length - 1)]?.id ?? "name";
}

export function road(state: RoadState, action: RoadAction): RoadState {
  const next = (s: Partial<RoadState>) => ({ ...state, refusal: null, ...s });
  switch (action.type) {
    case "name": {
      const business = action.business.trim();
      if (!business) return { ...state, refusal: "Give your business a name — any name; you can change it later." };
      return next({ business, at: Math.max(state.at, 1) });
    }
    case "idea": {
      const idea = action.idea.trim();
      if (idea.split(/\s+/).filter(Boolean).length < 3) return { ...state, refusal: "Say a little more — a sentence is enough, for example \"customers order bread for collection\"." };
      return next({ idea, at: Math.max(state.at, 2), dropped: false });
    }
    case "continue":
      if (state.at >= STOPS.length - 1) return state;
      if (stopAt(state) === "invite" && state.invited.length === 0) return { ...state, refusal: "Invite at least one person first: it is how you find out whether it works for someone other than you." };
      return next({ at: state.at + 1 });
    case "drop":
      return next({ dropped: true, at: 1, idea: "" });
    case "invite": {
      const email = action.email.trim().toLowerCase();
      if (!EMAIL.test(email)) return { ...state, refusal: "That does not look like an e-mail address." };
      if (state.invited.includes(email)) return { ...state, refusal: `${email} is already invited.` };
      return next({ invited: [...state.invited, email] });
    }
    case "public":
      if (!action.confirmed) return { ...state, refusal: "Tick the box to say you understand anyone will be able to open it." };
      return next({ isPublic: true });
    case "restart":
      return START;
  }
}

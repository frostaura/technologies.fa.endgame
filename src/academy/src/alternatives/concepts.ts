/**
 * The alternative interfaces under consideration (`#/alternatives`). Each is a whole way of
 * running an organisation on Endgame, designed from what Endgame can do rather than from the
 * console as it is, for a person who has never built software. None of them is the product: the
 * console does not change until one is chosen.
 */

export interface Concept {
  id: "ask" | "today" | "street" | "road";
  name: string;
  /** One line: the whole idea. */
  tagline: string;
  /** Who it suits best. */
  bestFor: string;
  /** The idea, in a few sentences. */
  idea: string;
  /** What you see first when you open it. */
  first: string;
  /** How you find a thing you want. */
  finding: string;
  /** What it deliberately leaves out or hides. */
  leavesOut: string[];
  /** What Endgame would need that it does not do today, for this interface to be whole. */
  needs: string[];
  /** Questions to ask yourself while you try it. */
  judge: string[];
}

export const CONCEPTS: Concept[] = [
  {
    id: "ask",
    name: "Just ask",
    tagline: "One conversation. You say what you want; it answers with things you can press.",
    bestFor: "People who would rather describe than click — and anyone on a phone.",
    idea: "There are no pages and no menu. There is one conversation with your organisation. Ask how things are, describe an idea, ask what you are spending: the answer comes back as a short sentence and, where there is something to do, a card with its buttons in it. Everything Endgame can do is one sentence away, and the history of the conversation is the history of the organisation.",
    first: "A greeting that says what changed since you were last here, and four suggestions to tap.",
    finding: "You ask. \"How is Order desk?\" \"What did we spend?\" \"Who is working on what?\"",
    leavesOut: ["Any menu, page or chart to learn", "Seeing everything at once — you see what you asked for"],
    needs: [
      "Every console action reachable from the assistant — today some are console-only (see the flows README, \"What an AI assistant cannot do that the console can\")",
      "Answer cards: an estimate, a verdict, a balance, a key box and an app as pressable cards inside the reply",
      "One organisation-wide conversation that knows which division or app you mean from the words alone",
      "A secure key box inside the conversation, so a key is never typed as an ordinary message",
    ],
    judge: ["Could a first-time owner start an idea without being told how?", "Do you miss seeing the whole organisation at once?", "Is it clear what the buttons in a card will spend?"],
  },
  {
    id: "today",
    name: "Today",
    tagline: "A short morning brief: what needs you, one at a time, and a calm line on everything else.",
    bestFor: "Busy owners who want to spend two minutes a day and trust the team with the rest.",
    idea: "Endgame does the work; you make the decisions. So the whole interface is the decisions — a verdict to accept, an app to try, a limit about to be reached, a key to add, a door to open to the public — one card at a time, each with a plain yes and a plain no, and a sentence that says what will happen. Under them, one line each for what is going well and what you spent. Everything else waits behind \"Show me everything\".",
    first: "\"5 things need you today\" and the first of them, in full.",
    finding: "You rarely look: what needs you comes to you. \"Show me everything\" lists every app by where it lives.",
    leavesOut: ["Browsing the organisation as a tree", "Watching the team work step by step"],
    needs: [
      "One queue of decisions across the whole organisation, ordered by what costs most to leave waiting",
      "Every decision answerable in one press, with its consequence written before you press it",
      "A daily brief, in plain words, as a page and as an e-mail",
    ],
    judge: ["After one minute, do you know what state the business is in?", "Is any decision missing the information you would need?", "Would you open this every day?"],
  },
  {
    id: "street",
    name: "The street",
    tagline: "Your organisation drawn as a street: a building per part of the business, a window per app.",
    bestFor: "People who think in places — \"the bakery\", \"the community side\" — rather than in lists.",
    idea: "Each part of the business is a building on one street. Each app is a window: lit when it is open and running, dimmed while it rests, scaffolded while it is built, and a sign in the window for an idea. The people working there stand in the doorway. Step into a building and you see its apps, its people, what it may spend, and which rules it keeps from the organisation and which it sets for itself — the inheritance you can see, rather than read about.",
    first: "The whole street, with anything waiting on you marked on its building.",
    finding: "You look for the building, then the window.",
    leavesOut: ["Long lists and tables", "Detail about a run — you see that it is being built, not how"],
    needs: [
      "A drawn map of the organisation that updates as apps wake, sleep and are built",
      "\"What applies here\" for any level in one view: each rule, and the level it comes from",
      "Placing a new idea by choosing its building, instead of picking a level from a list",
    ],
    judge: ["Can you tell which apps are healthy without reading a word?", "Does the inheritance make sense at a glance?", "Would it still work with twenty buildings?"],
  },
  {
    id: "road",
    name: "One step at a time",
    tagline: "A road from \"I have an idea\" to \"my customers use it\", with only the next step in front of you.",
    bestFor: "Someone on their very first day, and anyone who wants to be walked through it.",
    idea: "Getting a first app live is a journey of a few steps: name the business, say what you want, see the price, let it be researched, decide, watch it built, try it, invite people, and — only if you choose — open it to everyone. This interface is that road. One large card holds the step you are on and the one button it needs; the road beside it shows how far you have come and what is left. Each step says why it is there.",
    first: "\"What is your business called?\" and nothing else.",
    finding: "You do not look for anything: the road knows where you are. Earlier steps can be opened again.",
    leavesOut: ["Running many things at once", "Anything not on the road to a first app"],
    needs: [
      "A guided first run that carries on past research to building, trying, inviting and going public",
      "A road for each later idea, resumable where it was left",
      "An explanation of each step written for someone who has never built software",
    ],
    judge: ["Did you ever wonder what to do next?", "Did any step feel unnecessary?", "Once the first app is live, where would you go?"],
  },
];

export function concept(id: string): Concept | undefined {
  return CONCEPTS.find((c) => c.id === id);
}

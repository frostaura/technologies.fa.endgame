import { describe, expect, it } from "vitest";
import { buildWorld } from "../world/scenarios";
import { IDS } from "../world/default";
import { currentVersions, servicesUsed, updateOf } from "./appUpdates";

describe("Update available in the demo (`AppUpdateService`)", () => {
  it("marks an app built on an older Sign-in that it uses, and nothing for one built on today's versions", () => {
    const w = buildWorld("app-update-available", "owner").world;
    const court = w.apps.find((a) => a.id === IDS.tableBookings);
    expect(court && servicesUsed(w, court)).toContain("identity");
    expect(court && updateOf(w, court)).toEqual({
      services: [{ service: "identity", builtWith: "1.0", current: "1.1", changes: ["A person can add a passkey from a second device by scanning a code, without signing in again."] }],
    });
    if (court) court.builtWith = currentVersions();
    expect(court && updateOf(w, court)).toBeNull();
    const fresh = buildWorld("default", "owner").world;
    const plain = fresh.apps.find((a) => a.id === IDS.tableBookings);
    expect(plain && updateOf(fresh, plain)).toBeNull();
  });
});

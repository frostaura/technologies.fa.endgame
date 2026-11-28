import { describe, expect, it } from "vitest";
import type { Tree, Worker } from "@/store/types";
import { sharedNames } from "./treeModel";

const person = (id: string, name: string, kind: Worker["kind"] = "employee"): Worker => ({ id, name, role: "Builder", kind, activity: null, status: "idle", idle: false, standing: null }) as Worker;

describe("names more than one person goes by", () => {
  it("finds two people of one name across the tree, and never one person seen twice or a contractor", () => {
    const tree = {
      organisation: { workers: [person("e0", "Ada")] },
      divisions: [
        {
          workers: [person("e0", "Ada")],
          projects: [
            { workers: [person("e1", "Theo")], apps: [{ workers: [person("c1", "Contractor", "contractor")] }] },
            { workers: [person("e2", "Theo"), person("e3", "Nadia")], apps: [{ workers: [person("c2", "Contractor", "contractor"), person("e3", "Nadia")] }] },
          ],
        },
      ],
    } as unknown as Tree;
    expect([...sharedNames(tree)]).toEqual(["Theo"]);
    expect(sharedNames(undefined).size).toBe(0);
  });
});

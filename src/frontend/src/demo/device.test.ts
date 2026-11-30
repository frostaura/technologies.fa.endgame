import { describe, expect, it } from "vitest";
import { askDevice, cancelDeviceRequest, installDevice, newScreen } from "./device";

installDevice(() => [{ id: "u1", label: "Mara Ellison" }]);
const ask = () => askDevice({ action: "sign-in", site: "endgame.example", account: null, choices: [{ id: "u1", label: "Mara Ellison" }] });

describe("the device sheet belongs to the screen its press was made on", () => {
  it("never opens for a sign-in begun on the screen before (ID-02: the main lesson's sheet stood over its branch)", async () => {
    document.body.click();
    newScreen();
    await expect(ask()).resolves.toBeNull();
  });

  it("opens for a press made on the screen now shown", async () => {
    newScreen();
    document.body.click();
    const pending = ask();
    let settled = false;
    void pending.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    cancelDeviceRequest();
    await expect(pending).resolves.toBeNull();
  });
});

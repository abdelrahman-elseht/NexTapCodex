// The steps to allow the camera on the cashier phone (apps/owner/screens/counter/camera-help.tsx): each phone gets its own.
import { describe, expect, it } from "vitest";
import { cameraSteps } from "@/apps/owner/screens/counter/camera-help";

const words = (device: "iphone" | "android" | "computer", installed: boolean, browser: string) => {
  const { steps, still } = cameraSteps({ device, installed, browser }, "app.example");
  return [...steps, ...(still ? [still] : [])].map((step) => step.en).join(" ");
};

describe("how to allow the camera", () => {
  it("follows the phone in the cashier's hand", () => {
    expect(words("iphone", false, "Safari")).toContain("Website Settings");
    expect(words("iphone", true, "Safari")).toContain("Close this app");
    expect(words("iphone", false, "Chrome")).toContain("Press Apps, then Chrome.");
    expect(words("android", false, "Chrome")).toContain("lock or two short lines");
    expect(words("android", true, "Chrome")).toContain("Open the Chrome browser, not this app.");
    expect(words("android", false, "Samsung Internet")).toContain("Site permissions");
    expect(words("computer", false, "Edge")).toContain("Set Camera to Allow.");
  });

  it("says every step in both languages, and still has steps when the phone cannot be told", () => {
    for (const where of [null, { device: "iphone" as const, installed: true, browser: "Safari" }, { device: "android" as const, installed: false, browser: "Firefox" }]) {
      const { steps, still } = cameraSteps(where, "app.example");
      expect(steps.length).toBeGreaterThan(2);
      for (const step of [...steps, ...(still ? [still] : [])]) expect(step.ar).toMatch(/[\u0600-\u06FF]/);
    }
  });
});

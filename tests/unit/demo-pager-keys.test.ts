import { describe, expect, it } from "vitest";
import { pagerKeyPlan } from "../../scripts/demo-pager-keys.mjs";
import { pagerKeyPair } from "../../scripts/local-pager-keys.mjs";

const all = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];

describe("public demo pager keys", () => {
  it("keeps the demo's pair once both Workers have it, so connected phones keep ringing", () => {
    expect(pagerKeyPlan({ staff: all, owner: [...all, "OTHER"] }, {})).toBe("keep");
  });

  it("makes one new pair for both Workers when either lacks a key", () => {
    expect(pagerKeyPlan({ staff: [], owner: [] }, {})).toBe("create");
    expect(pagerKeyPlan({ staff: all, owner: ["VAPID_PUBLIC_KEY"] }, {})).toBe("create");
  });

  it("uses the DEMO_VAPID values only when all three are given", () => {
    expect(pagerKeyPlan({ staff: all, owner: all }, { VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b", VAPID_SUBJECT: "https://x" })).toBe("provided");
    expect(pagerKeyPlan({ staff: all, owner: all }, { VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "" })).toBe("keep");
  });

  it("makes keys in the shape the pager sender reads", async () => {
    const { publicKey, privateKey } = await pagerKeyPair();
    expect(Buffer.from(publicKey, "base64url")).toHaveLength(65);
    expect(Buffer.from(privateKey, "base64url")).toHaveLength(32);
  });
});

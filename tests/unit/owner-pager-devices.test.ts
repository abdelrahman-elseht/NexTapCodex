import { afterEach, describe, expect, it, vi } from "vitest";

const { ownerGet, ownerPost, ownerRequest } = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn(), ownerRequest: vi.fn() }));
vi.mock("@/apps/owner/api", () => ({ ownerGet, ownerPost, ownerRequest, ownerPath: (_business: string, _page: string, suffix: string) => suffix }));
import { connectThisDevice, decodeApplicationServerKey, listPagerDevices, pagerSupport, removePagerDevice, testRing } from "@/apps/owner/pager-devices";

const original = { window: globalThis.window, navigator: globalThis.navigator, Notification: globalThis.Notification, localStorage: globalThis.localStorage };
function browser(options: { ios?: boolean; standalone?: boolean; permission?: NotificationPermission; supported?: boolean } = {}) {
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) } });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent: options.ios ? "iPhone" : "Chrome", platform: options.ios ? "iPhone" : "Linux", maxTouchPoints: 0, ...(options.standalone ? { standalone: true } : {}), ...(options.supported === false ? {} : { serviceWorker: { register: vi.fn() } }) } });
  Object.defineProperty(globalThis, "window", { configurable: true, value: options.supported === false ? {} : { PushManager: class {}, Notification: {} } });
  Object.defineProperty(globalThis, "Notification", { configurable: true, value: { permission: options.permission ?? "default", requestPermission: vi.fn(async () => "granted") } });
  return storage;
}

afterEach(() => {
  vi.resetAllMocks();
  for (const key of Object.keys(original) as Array<keyof typeof original>) Object.defineProperty(globalThis, key, { configurable: true, value: original[key] });
});

describe("pagerSupport", () => {
  it("reports unsupported browsers", () => { browser({ supported: false }); expect(pagerSupport()).toBe("unsupported"); });
  it("reports denied notification permission", () => { browser({ permission: "denied" }); expect(pagerSupport()).toBe("denied"); });
  it("requires an iOS home screen install", () => { browser({ ios: true }); expect(pagerSupport()).toBe("ios-needs-home-screen"); });
  it("supports installed iOS and regular browsers", () => { browser({ ios: true, standalone: true }); expect(pagerSupport()).toBe("ok"); browser(); expect(pagerSupport()).toBe("ok"); });
});

describe("VAPID key conversion", () => {
  it("decodes base64url bytes without browser push support", () => {
    expect(Array.from(decodeApplicationServerKey("-_8"))).toEqual([251, 255]);
  });
});

describe("pager route errors", () => {
  const branchOnly = "This business has branches, so the pager runs on each branch page.";
  const editAccess = "You need edit access to this page.";
  it("translates 404 and 409 responses from each operation", async () => {
    const operations = [
      () => listPagerDevices("business", "page"),
      () => connectThisDevice("business", "page"),
      () => removePagerDevice("business", "page", "device"),
      () => testRing("business", "page"),
    ];
    for (const operation of operations) {
      for (const status of [404, 409]) {
        browser();
        ownerGet.mockRejectedValueOnce(Object.assign(new Error("request failed"), { status }));
        ownerPost.mockRejectedValueOnce(Object.assign(new Error("request failed"), { status }));
        ownerRequest.mockRejectedValueOnce(Object.assign(new Error("request failed"), { status }));
        await expect(operation()).rejects.toThrow(branchOnly);
      }
    }
  });
  it("translates 403 responses", async () => {
    ownerGet.mockRejectedValueOnce(Object.assign(new Error("request failed"), { status: 403 }));
    await expect(listPagerDevices("business", "page")).rejects.toThrow(editAccess);
  });
});

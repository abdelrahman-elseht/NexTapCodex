// Covers the + quick actions menu: entries follow the screen you are on, never repeat the app-wide Actions menu, hide
// pager screens on pages that do not run in-store, and every "press" entry has its control marked on a screen.
// Also covers the Media library's "used for" names.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { screenFromPath, screenQuickActions } from "@/apps/owner/quick-actions-menu";
import { mediaUse } from "@/apps/owner/screens/media";

const screens = ["overview", "share", "catalog", "schedules", "media", "analytics", "leads", "wifi", "pager-devices", "order-history", "loyalty", "requests", "collaborators", "usage"];

function ownerSources(dir = "apps/owner"): string {
  return readdirSync(dir).map((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" || name === "public" ? "" : ownerSources(path);
    return /\.tsx?$/.test(name) && !name.startsWith("quick-actions") ? readFileSync(path, "utf8") : "";
  }).join("\n");
}

describe("quick actions on a phone", () => {
  it("has no floating button: it sits in the wide screens' context line only", () => {
    const workspace = readFileSync("apps/owner/workspace.tsx", "utf8");
    expect(workspace.match(/<QuickActions/g)).toHaveLength(1);
    expect(workspace).toContain('flex-wrap items-center justify-between gap-3 max-md:hidden');
  });
  it("leaves Wi-Fi setup's pinned Cancel and Done above the bottom bar", () => {
    expect(readFileSync("apps/owner/phone.css", "utf8")).toContain('[data-testid="owner-main"] [data-editor-footer]:not(dialog *) { bottom: var(--nx-bar)');
  });
});

describe("quick actions per screen", () => {
  it("reads the screen from the owner path", () => {
    expect(screenFromPath("/owner/businesses/b/pages/p/order-history")).toBe("order-history");
    expect(screenFromPath("/owner/businesses/b/pages/p/pages/hero")).toBe("pages");
    expect(screenFromPath("/owner/businesses/b/pages/p")).toBe("overview");
  });

  it("gives each screen its own actions, not the same list everywhere", () => {
    const ids = (screen: string) => screenQuickActions(screen, true).map((action) => action.id);
    expect(ids("order-history")).toEqual(["export-csv", "today", "go-pager-devices"]);
    expect(ids("pager-devices")).toEqual(["connect-device", "test-ring", "counter-mode", "go-order-history"]);
    expect(ids("catalog")).toEqual(["add-product", "sold-out", "add-category", "go-schedules"]);
    expect(ids("leads")).toContain("export-leads");
    expect(new Set(screens.map((screen) => ids(screen).join())).size).toBeGreaterThan(10);
    for (const screen of screens) expect(ids(screen).length).toBeGreaterThan(0);
  });

  it("never offers a screen as a quick action on itself", () => {
    for (const screen of screens) {
      expect(screenQuickActions(screen, true).some((action) => "go" in action && action.go === screen)).toBe(false);
    }
  });

  it("leaves pager screens out on pages that do not run in-store", () => {
    for (const screen of screens) {
      expect(screenQuickActions(screen, false).some((action) => "go" in action && ["pager-devices", "order-history", "loyalty"].includes(action.go))).toBe(false);
    }
  });

  it("marks the control of every press entry on a screen", () => {
    const sources = ownerSources();
    for (const screen of screens) {
      for (const action of screenQuickActions(screen, true)) {
        if (!("press" in action)) continue;
        const marked = sources.includes(`data-quick-action="${action.press}"`) || sources.includes(`? "${action.press}" : undefined`);
        expect(marked, `${screen}: ${action.press}`).toBe(true);
      }
    }
  });
});

describe("media library names", () => {
  it("says what a photo is for from its fixed size", () => {
    expect(mediaUse({ width: 350, height: 440 }, "en")).toBe("Item photo");
    expect(mediaUse({ width: 780, height: 378 }, "en")).toBe("Cover photo");
    expect(mediaUse({ width: 222, height: 222 }, "ar")).toBe("الشعار");
    expect(mediaUse({ width: 1200, height: 900 }, "en")).toBe("Older upload (no fixed spot)");
    expect(mediaUse({ width: null, height: null }, "en")).toBe("Older upload (no fixed spot)");
  });

  it("has no upload button: photos are added where they go, with the right crop", () => {
    const source = readFileSync("apps/owner/screens/media.tsx", "utf8");
    expect(source).not.toContain('type="file"');
    expect(source).not.toContain("prepareOwnerMediaUpload");
  });
});

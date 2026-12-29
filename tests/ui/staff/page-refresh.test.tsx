import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LocaleProvider } from "@/apps/shared/locale";
import type { StaffPageRefresh, StaffPageRefreshRun } from "@/apps/staff/features/staff-api";
import { RefreshPanel } from "@/apps/staff/features/screens/page-refresh";
import { refreshReason, refreshSummary } from "@/apps/staff/features/screens/page-refresh-model";

const view = (run: Partial<StaffPageRefreshRun>, listed: StaffPageRefresh["listed"] = []): StaffPageRefresh => ({ listed, run: {
  id: "r1", state: "check", total: 12, refreshed: 1, unchanged: 0, skipped: 0, failed: 0, undone: 0, kept: 0, errorCode: null, startedBy: "ana",
  startedAt: "2026-12-28T10:00:00.000Z", updatedAt: "2026-12-28T10:00:00.000Z", firstPage: { pageId: "p1", business: "Test Cafe", title: "Main", url: "https://host.test/b/test" }, ...run } });
const draw = (value: StaffPageRefresh, locale: "en" | "ar" = "en") => renderToStaticMarkup(<LocaleProvider locale={locale}><RefreshPanel initial={value} /></LocaleProvider>);

describe("Refresh pages screen", () => {
  it("offers only a first page before any run", () => {
    const html = draw({ run: null, listed: [] });
    expect(html).toContain("Start with one page");
    expect(html).not.toContain("Go back");
  });

  it("asks for a look at the first page before the others, with a way back", () => {
    const html = draw(view({}));
    expect(html).toContain("Look at the first page");
    expect(html).toContain('href="https://host.test/b/test"');
    // It opens a page, so a screen reader hears a link: Base UI's Button would call it a button.
    const open = /<a [^>]*href="https:\/\/host\.test\/b\/test"[^>]*>/.exec(html)?.[0];
    expect(open).not.toContain('role="button"');
    // It keeps the outline of the buttons beside it.
    expect(open).toContain("border-border");
    expect(open).not.toContain("border-transparent");
    expect(html).toContain("It looks right, refresh the other 11");
    expect(html).toContain("Go back to the old version");
    expect(html).not.toContain("Start with one page");
  });

  it("shows how far it is and Stop while it runs", () => {
    const html = draw(view({ state: "running", refreshed: 4, unchanged: 2 }));
    expect(html).toContain("6 of 12 pages done");
    expect(html).toContain(">Stop<");
    expect(html).not.toContain("It looks right");
  });

  it("says why it stopped, on which page, and lets staff go on or back", () => {
    const html = draw(view({ state: "stopped", refreshed: 3, failed: 1, errorCode: "refresh_site_file_missing" },
      [{ pageId: "p4", businessId: "b4", business: "Blue Cup", title: "Main", slug: "blue", result: "failed", reason: "refresh_site_file_missing" }]));
    expect(html).toContain("The update lacks a file this page needs");
    expect(html).toContain("Blue Cup");
    expect(html).toContain("Go on with the other 8");
    expect(html).toContain("Go back to the old version");
  });

  it("does not offer to go on when the first page itself failed", () => {
    const html = draw(view({ state: "stopped", refreshed: 0, failed: 1, errorCode: "refresh_failed" }));
    expect(html).not.toContain("Go on with");
    expect(html).not.toContain("Go back to the old version");
    expect(html).toContain("Start with one page");
  });

  it("speaks Arabic in every state", () => {
    for (const state of ["first", "check", "running", "stopped", "done", "undoing", "undone"] as const) {
      const words = refreshSummary(view({ state, kept: 1, undone: 2 }), "ar");
      expect(`${words.title} ${words.text}`, state).not.toMatch(/[A-Za-z]{4,}/);
      expect(draw(view({ state }), "ar"), state).toContain(words.title);
    }
    expect(refreshReason("anything_new", "ar")).toBe("تعذر إنشاء النسخة الجديدة. اسأل مطوّر NexTap قبل المتابعة.");
  });
});

// The announcement editor (screens/live-editor/editors/update-editor.tsx) asks whether it changes today's hours, in both
// languages, and shows the special date today already has. The date rules: tests/unit/owner-today-hours.test.ts.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpdateEditor } from "@/apps/owner/screens/live-editor/editors/update-editor";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { EditorProps } from "@/apps/owner/screens/live-editor/editors/types";

const model = (extra: Partial<ProfileModel> = {}) => ({ ...normalizeProfileModel({ language: "en", businessName: "Kiosk" }, "ltr"),
  openingWeek: { timezone: "Africa/Cairo", intervals: [] }, ...extra });
const render = (locale: "en" | "ar", value: ProfileModel) => renderToStaticMarkup(
  <UpdateEditor {...({ ctx: { locale }, model: value, onChange: () => undefined } as unknown as EditorProps)} />);
const chosen = (html: string) => />([^<]*)<\/button>/.exec(html.slice(html.indexOf('aria-checked="true"')))![1];
const times = (html: string) => [...html.matchAll(/<input[^>]*type="time"[^>]*>/g)].map((match) => /value="([^"]*)"/.exec(match[0])![1]);

describe("does this announcement change today's hours", () => {
  afterEach(() => vi.useRealTimers());
  const at = () => vi.useFakeTimers({ now: new Date("2026-12-24T10:00:00Z") });

  it("asks under the text, with No chosen, today's date and what happens next", () => {
    at();
    const html = render("en", model());
    expect(html.indexOf("Does this change today")).toBeGreaterThan(html.indexOf("update-message"));
    expect(chosen(html)).toBe("No");
    for (const words of ["Today is Thursday 24 December.", "Closed today", "Different hours today", "after you publish", "Opening hours"]) expect(html).toContain(words);
    expect(times(html)).toEqual([]);
    const arabic = render("ar", model());
    for (const words of ["ده بيغيّر مواعيد النهارده؟", "لأ", "مقفول النهارده", "مواعيد مختلفة النهارده", "بعد النشر", "ساعات العمل"]) expect(arabic).toContain(words);
  });

  it("shows the special date today already has, with its times", () => {
    at();
    const html = render("en", model({ openingExceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: [{ startMinute: 1200, endMinute: 120 }] }] }));
    expect(chosen(html)).toBe("Different hours today");
    expect(times(html)).toEqual(["20:00", "02:00"]);
    expect(html).toContain("Closes after midnight");
    expect(chosen(render("en", model({ openingExceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: [] }] })))).toBe("Closed today");
  });

  it("says when a longer special date covers today and when the page has no hours to change", () => {
    at();
    expect(render("en", model({ openingExceptions: [{ from: "2026-12-01", to: "2026-12-30", hours: [] }] })))
      .toContain("special dates 2026-12-01 to 2026-12-30");
    const bare: ProfileModel = model({ openingExceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: [] }] });
    delete bare.openingWeek;
    expect(render("en", bare)).toContain("no opening hours yet");
  });
});

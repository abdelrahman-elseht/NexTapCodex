/** Arabic owner and staff screens: no English titles or shared stand-in subtitles, and the owner editor's pills follow the owner's language. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AsyncRegion } from "@/apps/shared/data-state";
import { LocaleProvider } from "@/apps/shared/locale";
import { staffNavigation } from "@/apps/staff/features/staff-navigation";
import { staffScreenCopy, staffScreenIds } from "@/apps/staff/features/staff-screens";
import { batchCreatedLabel, cardStateLabel, pageFacts } from "@/apps/staff/features/staff-wording";

const arabic = /[؀-ۿ]/;
const englishWord = /[A-Za-z]{3,}/;

describe("staff screens in Arabic", () => {
  it("give every operations screen its own Arabic title and subtitle", () => {
    const subtitles = staffScreenIds.map((id) => staffScreenCopy(id, "ar").subtitle);
    expect(new Set(subtitles).size).toBe(staffScreenIds.length);
    for (const id of staffScreenIds) {
      const { title, subtitle } = staffScreenCopy(id, "ar");
      expect(title, id).toMatch(arabic);
      expect(subtitle, id).toMatch(arabic);
      expect(`${title} ${subtitle}`, id).not.toMatch(englishWord);
    }
    expect(staffScreenCopy("analytics", "ar").title).toBe("التحليلات");
    expect(staffScreenCopy("audit", "ar").title).toBe("سجل التدقيق");
    expect(staffScreenCopy("analytics", "en").title).toBe("Analytics");
  });

  it("cover every business screen in the sidebar that opens the operations screen", () => {
    const own = new Set(["overview", "branches", "profile", "directory", "palettes", "access"]);
    for (const item of staffNavigation.flatMap((group) => group.items)) {
      if (own.has(item.id)) continue;
      const leaf = item.href.split("/").at(-1) ?? "";
      expect(staffScreenIds, item.id).toContain(leaf);
    }
  });

  it("never fall back to English in Arabic for an unknown screen", () => {
    const { title, subtitle } = staffScreenCopy("something-new", "ar");
    expect(`${title} ${subtitle}`).not.toMatch(englishWord);
  });

  it("show card states, batch messages and page facts as Arabic words", () => {
    for (const state of ["inactive", "active", "disabled", "retired", "unknown_state"]) expect(cardStateLabel(state, "ar")).not.toMatch(englishWord);
    expect(batchCreatedLabel("B-12", 25, "ar")).toBe("تم إنشاء الدفعة B-12 وفيها 25 بطاقة.");
    const facts = pageFacts({ title: "Test Café", slug: "test-cafe", templateId: "prototype", language: "ar", draftRevision: 3, publicationVersion: 2, availabilityState: "available", catalogEnabled: true }, "ar");
    for (const [term] of facts) expect(term).toMatch(arabic);
    expect(Object.fromEntries(facts)).toMatchObject({ "اللغة": "العربية", "الإتاحة": "ظاهرة", "الكتالوج": "مفعّل" });
  });
});

describe("shared loading and error states", () => {
  it("speak the app's language", () => {
    const error = renderToStaticMarkup(<LocaleProvider locale="ar"><AsyncRegion state={{ status: "error", error: { code: "x", message: "تعذر التحميل", requestId: "r-1" } }} onRetry={() => undefined} empty={null}>{() => null}</AsyncRegion></LocaleProvider>);
    expect(error).toContain("أعد المحاولة");
    expect(error).toContain("رقم الطلب");
    expect(error).not.toContain("Retry");
    const loading = renderToStaticMarkup(<LocaleProvider locale="ar"><AsyncRegion state={{ status: "loading" }} onRetry={() => undefined} empty={null}>{() => null}</AsyncRegion></LocaleProvider>);
    expect(loading).toContain("جارٍ التحميل");
  });
});

describe("owner page editor in Arabic", () => {
  const bridge = readFileSync(new URL("../../../workers/phase1-foundation/public/profile-assets/editor/editor-bridge.js", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../../../apps/owner/screens/live-editor/live-editor-screen.tsx", import.meta.url), "utf8");

  it("opens the Edit frame with the owner's language, and the pills follow it, not the page's", () => {
    expect(editor).toContain("ownerPath(businessId, pageId, `/preview?ui=${locale}`)");
    expect(bridge).toContain('new URLSearchParams(location.search).get("ui")');
    expect(bridge).toContain('(ui === "ar" || ui === "en" ? ui : document.documentElement.lang) === "ar"');
  });

  it("puts the English + Add cards and example offer into Arabic", () => {
    expect(bridge).toContain('".nextap-editor-add-card:not([data-ui]),.nextap-editor-add-chip:not([data-ui])"');
    for (const words of ["إضافة منتج", "إضافة فئة", "+ إضافة عرض", "مثال على عرض"]) expect(bridge).toContain(words);
  });
});

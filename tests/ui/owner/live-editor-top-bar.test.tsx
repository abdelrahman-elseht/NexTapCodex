// Guards the Pages top bar's two views: Edit (pills and example content) and Customer view (the page as customers will see it).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TopBar, type PreviewMode } from "@/apps/owner/screens/live-editor/top-bar";

const bar = (mode: PreviewMode, locale: "en" | "ar" = "en") => renderToStaticMarkup(
  <TopBar locale={locale} title="Northside" status="saved" mode={mode} publishing={false} disabled={false}
    onToggleLocale={() => undefined} onModeChange={() => undefined} onPublish={() => undefined} />,
);

describe("live editor top bar", () => {
  it("offers Edit and Customer view as one switch, with the open view pressed", () => {
    const edit = bar("edit");
    expect(edit).toContain('aria-pressed="true" aria-label="Edit the page"');
    expect(edit).toContain('aria-pressed="false" aria-label="See the page exactly as customers will"');
    expect(edit).toContain("Saved privately");
    const customer = bar("customer");
    expect(customer).toContain('aria-pressed="true" aria-label="See the page exactly as customers will"');
    expect(customer).toContain("As customers will see it, with your unpublished changes");
    expect(customer).not.toContain("Taps do not edit");
  });

  it("lets the title follow its own text direction, so an English name in Arabic is not clipped at its start", () => {
    expect(bar("edit", "ar")).toContain('<h1 dir="auto"');
  });

  it("names both views in Arabic", () => {
    const html = bar("customer", "ar");
    expect(html).toContain("عرض العميل");
    expect(html).toContain("كما سيراها العملاء، مع تعديلاتك غير المنشورة");
  });
});

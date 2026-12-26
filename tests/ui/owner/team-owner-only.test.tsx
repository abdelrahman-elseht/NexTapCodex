// What the Team page shows someone who is not the owner (screens/team/owner-only.tsx): who may invite and a ready
// WhatsApp message, and no form. Excludes the Worker's refusal (tests/integration/phase2-contracts/owner/).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OwnerOnly } from "@/apps/owner/screens/team/owner-only";

describe("Team page for someone who is not the owner", () => {
  it("says who may invite and gives the way to ask, with no form, in both languages", () => {
    for (const [locale, title, ask] of [["en", "Only the owner can invite people", "Ask the owner"], ["ar", "صاحب النشاط وحده يدعو الأشخاص", "اطلب من صاحب النشاط"]] as const) {
      const html = renderToStaticMarkup(<OwnerOnly locale={locale} />);
      expect(html).toContain(title);
      expect(html).toContain(ask);
      expect(html).toContain("https://wa.me/?text=");
      expect(html).not.toMatch(/<form|<input|type="submit"/);
    }
  });
});

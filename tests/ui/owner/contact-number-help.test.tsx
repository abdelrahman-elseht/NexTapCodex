// Guards the two helps under a number box on "Phone and links": the mobile number hint, and "Same as phone" on a
// WhatsApp number that differs from the page's phone, in both languages.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EntryScreen } from "@/apps/owner/screens/live-editor/contact/entry-screen";
import { newContactEntry, type ContactKind } from "@/workers/phase1-foundation/src/domain/profile-contacts";

const draw = (locale: "en" | "ar", kind: ContactKind, value: string, phone: string) => renderToStaticMarkup(
  <EntryScreen locale={locale} entry={newContactEntry(kind, value)} phone={phone} orders={false} second={null} canMoveUp={false} canMoveDown={false}
    onBack={() => {}} onSave={() => {}} onMove={() => {}} onRemove={() => {}} footer={null} />);

describe.each([
  ["en", "Same as phone", "Egyptian mobile, for example 01012345678."],
  ["ar", "نفس رقم الهاتف", "رقم محمول مصري، مثل 01012345678."],
] as const)("number helps (%s)", (locale, same, hint) => {
  it("offers the phone's number on a WhatsApp number that differs from it", () => {
    expect(draw(locale, "whatsapp", "01100000000", "01012345678")).toContain(same);
    expect(draw(locale, "whatsapp", "01012345678", "01012345678")).not.toContain(same);
    expect(draw(locale, "whatsapp", "01100000000", "")).not.toContain(same);
    expect(draw(locale, "whatsapp", "+201012345678", "01012345678")).not.toContain(same);
  });

  it("says what a mobile number looks like, under a mobile only", () => {
    expect(draw(locale, "mobile", "01012345678", "01012345678")).toContain(hint);
    expect(draw(locale, "whatsapp", "01100000000", "01012345678")).not.toContain(hint);
  });
});

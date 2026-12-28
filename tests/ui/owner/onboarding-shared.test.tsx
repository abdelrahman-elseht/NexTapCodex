// Covers the rules the café setup shares with the setup used before it (apps/owner/screens/onboarding/): the saved
// charges, a service card's number, reading a saved progress, Home's checklist and no filler copy.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { chargesOf, defaultCart, readCart, writeCart, cartProblem } from "@/apps/owner/screens/onboarding/cart";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { Checklist } from "@/apps/owner/screens/onboarding/home-cards";
import { actionOf, addressShown, cardFor, withAddress, withService } from "@/apps/owner/screens/onboarding/services";
import { normalizeProgress, type FieldStatuses, type Locale, type ServiceOption, type Step } from "@/apps/owner/screens/onboarding/types";

const noop = () => undefined;
const locales: Locale[] = ["ar", "en"];
const render = (node: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
const FORBIDDEN = [/set by the NexTap team/i, /written by the team/i, /locked/i, /الفريق/, /مقفول/, /team when your account/i];

describe("saved charges", () => {
  it("the saved charges ask what the page offers: the service charge always, delivery only with delivery, zero and Arabic digits read", () => {
    // a service charge chosen on a page with no on-site orders yet is kept (on the on-site charges, no on-site tax), not lost
    expect(chargesOf({ ...defaultCart(), service: true }, ["delivery", "pickup"])).toEqual({ onsite: { servicePercent: 12 }, delivery: { taxPercent: 14 }, pickup: { taxPercent: 14 } });
    expect(cartProblem({ ...defaultCart(), service: true, servicePercent: "x" }, ["delivery"])).toBe("service");
    expect(chargesOf(defaultCart(), ["onsite", "delivery", "pickup"])).toEqual({ onsite: { taxPercent: 14 }, delivery: { taxPercent: 14 }, pickup: { taxPercent: 14 } });
    expect(chargesOf({ ...defaultCart(), service: true, deliveryFee: "20" }, ["onsite", "delivery"])).toEqual({ onsite: { taxPercent: 14, servicePercent: 12 }, delivery: { taxPercent: 14, deliveryFeeMinor: 2000 } });
    expect(chargesOf({ ...defaultCart(), service: true, deliveryFee: "20" }, ["onsite"])).toEqual({ onsite: { taxPercent: 14, servicePercent: 12 } });
    expect(cartProblem({ ...defaultCart(), tax: "edit", taxPercent: "abc" }, ["onsite"])).toBe("tax");
    // zero is "no charge", and Arabic digits with a comma are read, not refused
    const zero = { ...defaultCart(), tax: "edit" as const, taxPercent: "0", service: true, servicePercent: "٠", deliveryFee: "0" };
    expect(cartProblem(zero, ["onsite", "delivery"])).toBeNull();
    expect(chargesOf(zero, ["onsite", "delivery"])).toEqual({});
    expect(chargesOf({ ...defaultCart(), tax: "none", deliveryFee: "١٢،٥٠" }, ["delivery"])).toEqual({ delivery: { deliveryFeeMinor: 1250 } });
    const written = writeCart(normalizeProfileModel({ businessName: "Cafe" }, "ltr"), { ...defaultCart(), service: true }, ["onsite"]);
    expect(readCart(written)).toMatchObject({ tax: "keep", service: true, servicePercent: "12" });
  });
});

describe("a service card's button", () => {
  const events: ServiceOption = { id: "events", en: "Events", ar: "مناسبات", source: "detected" };
  const ticked = normalizeProfileModel({ businessName: "Cafe", language: "ar", contact: { phone: "01000000000", whatsapp: "01011111111" }, services: [cardFor(events, "ar")] }, "rtl");

  it("a service number equal to the main number is not stored, so the card keeps following it", () => {
    const service = ticked.services[0]!;
    expect(actionOf(service, ticked)).toBe("whatsapp");
    expect(addressShown(service, ticked)).toBe("01011111111");
    expect(withAddress(service, ticked, "01011111111").cta?.address).toBeUndefined();
    expect(withAddress(service, ticked, "01022222222").cta?.address).toBe("01022222222");
    expect(withService(ticked, { ...service, title: "x" }).services).toHaveLength(1);
  });
});

describe("saved progress", () => {
  it("fills missing progress fields and unknown steps", () => {
    const progress = normalizeProgress({ step: "bogus" as Step, fields: { nameAr: "ok" } as FieldStatuses, aiAvailable: true });
    expect(progress.step).toBe("welcome");
    expect(progress.fields.nameAr).toBe("ok");
    expect(progress.fields.phone).toBe("empty");
    expect(progress.skipped).toEqual([]);
  });

  it("reads the step names an earlier build saved: photos became welcome and contact became the quick actions", () => {
    expect(normalizeProgress({ step: "photos" as Step }).step).toBe("welcome");
    expect(normalizeProgress({ step: "contact" as Step, skipped: ["contact", "menu", "photos"] }).step).toBe("quick");
    expect(normalizeProgress({ skipped: ["contact", "menu", "contact"] as string[] }).skipped).toEqual(["quick", "menu"]);
  });
});

describe("Home's checklist", () => {
  it.each(locales)("renders the checklist in %s with ticks from saved data and a hide button", (locale) => {
    const t = copyFor(locale);
    const html = render(<Checklist t={t} onHide={noop} onQr={noop}
      items={[{ id: "menu", route: "catalog", done: true }, { id: "hours", route: "pages", done: false }, { id: "wifi", route: "wifi", done: false }, { id: "qr", route: "share", done: false }]}
      hrefs={{ menu: "/m", hours: "/h", wifi: "/w", qr: "/q" }} />);
    expect(html).toContain(t.home.checklistTitle);
    expect(html).toContain(t.home.progress(1, 4));
    expect(html.match(/data-done="true"/g)).toHaveLength(1);
    expect(html).toContain(t.home.hide);
    for (const label of Object.values(t.home.items)) expect(html).toContain(label);
  });
});

describe("copy", () => {
  it.each(locales)("has no filler lines in %s", (locale) => {
    const t = copyFor(locale);
    const text = JSON.stringify(t, (_key, value) => (typeof value === "function" ? value("x", 2) : value));
    for (const pattern of FORBIDDEN) expect(text).not.toMatch(pattern);
  });
});

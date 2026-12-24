// Covers the owner onboarding wizard: every step in Arabic and English, field status looks, the page step's disabled
// Continue, the confirm sheets (template and publish with red fields), skipping, publish only on the last step, the steps a plan
// has, the top bar's three parts and flip, the Home checklist, the cart rules, and no filler copy.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { siteTemplates } from "@/workers/phase1-foundation/src/domain/site-templates";
import { chargesOf, defaultCart, readCart, writeCart, cartProblem } from "@/apps/owner/screens/onboarding/cart";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { ConfirmBody } from "@/apps/owner/screens/onboarding/confirm-sheet";
import { FieldRow } from "@/apps/owner/screens/onboarding/field-row";
import { footerModel, WizardFooter, type FooterInput } from "@/apps/owner/screens/onboarding/footer";
import { Checklist, resumeCardIsDue, wizardIsDue } from "@/apps/owner/screens/onboarding/home-cards";
import type { AddOnCard } from "@/apps/owner/screens/onboarding/options";
import { publishSheet, templateSheet } from "@/apps/owner/screens/onboarding/sheets";
import { actionOf, addressShown, cardFor, withAddress, withService } from "@/apps/owner/screens/onboarding/services";
import { CartStep } from "@/apps/owner/screens/onboarding/steps/cart";
import { Checkpoint } from "@/apps/owner/screens/onboarding/steps/checkpoint";
import { DoneStep } from "@/apps/owner/screens/onboarding/steps/done";
import { MediaStep } from "@/apps/owner/screens/onboarding/steps/media";
import { MenuStep } from "@/apps/owner/screens/onboarding/steps/menu";
import { OffersStep } from "@/apps/owner/screens/onboarding/steps/offers";
import { OptionsStep } from "@/apps/owner/screens/onboarding/steps/options";
import { everyDay, withWeek } from "@/apps/owner/screens/onboarding/hours-week";
import { HoursField } from "@/apps/owner/screens/onboarding/steps/hours-field";
import { PageStep } from "@/apps/owner/screens/onboarding/steps/page";
import { PublishStep } from "@/apps/owner/screens/onboarding/steps/publish";
import { QuickStep } from "@/apps/owner/screens/onboarding/steps/quick";
import { ServicesStep } from "@/apps/owner/screens/onboarding/steps/services";
import { WelcomeStep, type Uploads } from "@/apps/owner/screens/onboarding/steps/welcome";
import { TopBar } from "@/apps/owner/screens/onboarding/top-bar";
import { stepperSteps, visibleSteps } from "@/apps/owner/screens/onboarding/use-onboarding";
import { settleSocialPhotos, type PhotoItem } from "@/apps/owner/screens/onboarding/use-photo-intake";
import { emptyStatuses, isCheckpoint, normalizeProgress, STEPS, withoutSkipped, withSkipped, type FieldStatuses, type Locale, type PageScreen, type ServiceOption, type Step, type TextFieldKey } from "@/apps/owner/screens/onboarding/types";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";

const noop = () => undefined;
const locales: Locale[] = ["ar", "en"];
const render = (node: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
const values: Record<TextFieldKey, string> = { nameAr: "جريفين كافيه", nameEn: "Griffin Café", area: "", phone: "01000000000", whatsapp: "01000000000", address: "", hours: "" };
const target = { businessId: "b1", pageId: "p1" };
const serviceOptions: ServiceOption[] = [{ id: "events", en: "Events", ar: "مناسبات", source: "detected" }, { id: "catering", en: "Catering", ar: "تموين", source: "suggested" }];
const fields = (change: Partial<FieldStatuses> = {}): FieldStatuses => ({ ...emptyStatuses(), nameAr: "ok", nameEn: "ok", phone: "unsure", whatsapp: "unsure", ...change });
const model = () => normalizeProfileModel({ businessName: "Cafe", language: "ar" }, "rtl");
const base: Omit<FooterInput, "t" | "step"> = {
  steps: visibleSteps(true, true), name: "Mona", reading: false, pageReds: 0, quickReds: 0, templateReady: true, templateChosen: false, cartBad: false, basicsMet: true, busy: false,
};
const uploads = (change: Partial<Uploads> = {}): Uploads => ({
  ai: true, reading: false, phase: "idle", menuPhase: "idle", social: [], menu: [], logo: null, cover: null,
  onSocial: noop, onMenu: noop, onRemoveSocial: noop, onRemoveMenu: noop, onLogo: noop, onCover: noop, onClear: noop, onRetry: noop, ...change,
});
type PageChange = Partial<{ screen: PageScreen; model: ReturnType<typeof model>; fields: FieldStatuses; aiFilled: ReadonlySet<TextFieldKey>; foundByAi: boolean; suggested: string[]; closest: string | null; current: string; fixed: string | null }>;
/** The page step on one of its three screens. */
const pageProps = (locale: Locale, change: PageChange = {}): React.ComponentProps<typeof PageStep> => {
  const t = copyFor(locale);
  const shown = { screen: "name" as PageScreen, model: model(), fields: fields(), aiFilled: new Set<TextFieldKey>(), foundByAi: false, suggested: [], closest: null, current: "classic", fixed: null, ...change };
  return {
    screen: shown.screen,
    name: { t, model: shown.model, values, fields: shown.fields, aiFilled: shown.aiFilled, personName: "Mona", foundByAi: shown.foundByAi, templateId: "olive", target, nonce: 1, ready: true, onEdit: noop, onConfirm: noop },
    hours: { t, locale, model: shown.model, values, hoursStatus: shown.fields.hours, hoursHint: "", onConfirm: noop, onHours: noop, onModel: noop },
    style: { frames: { t, target, nonce: 1, ready: true, draw: null, waiting: false }, locale, suggested: shown.suggested, closest: shown.closest, current: shown.current, fixed: shown.fixed, onPick: noop, onFull: noop },
  };
};
const FORBIDDEN = [/set by the NexTap team/i, /written by the team/i, /locked/i, /الفريق/, /مقفول/, /team when your account/i];

describe("wizard steps render in Arabic and English", () => {
  const card = (uid: string, change: Partial<AddOnCard> = {}): AddOnCard => ({ uid, categoryKey: "c1", sectionTitle: "Burgers", title: "Extras", names: ["Cheese", "Bacon"], prices: ["", "5"], applyTo: ["a", "b"], tooBig: [], ticked: false, own: false, edited: false, pickOne: false, ...change });

  it.each(locales)("renders every step in %s", (locale) => {
    const t = copyFor(locale);
    const ctx = { businessId: "b1", pageId: "p1", locale };
    const withService = normalizeProfileModel({ businessName: "Cafe", language: "ar", services: [cardFor(serviceOptions[0]!, "ar")] }, "rtl");
    const html = [
      render(<WelcomeStep t={t} name="Mona" onName={noop} uploads={uploads()} />),
      render(<PageStep {...pageProps(locale, { aiFilled: new Set<TextFieldKey>(["nameAr"]), foundByAi: true })} />),
      render(<QuickStep t={t} values={values} fields={fields()} aiFilled={new Set()} extras={{ instapay: [], vodafone: "", links: [] }} wifi={{ ssid: "", password: "" }} onWifi={noop} onExtras={noop} onEdit={noop} onConfirm={noop} />),
      render(<ServicesStep t={t} locale={locale} model={withService} options={serviceOptions} writing={new Set()} failed={new Set()} onTick={noop} onAdd={noop} onChange={noop} onRemove={noop} />),
      render(<Checkpoint t={t} kind="home" target={target} nonce={1} ready hasItems />),
      render(<MenuStep t={t} ctx={ctx} aiAvailable onSaved={noop} />),
      render(<MediaStep t={t} ctx={ctx} aiAvailable model={model()} catalog={{ categories: [{ id: "c1", title: { ar: "قهوة", en: "Coffee" } }], products: [{ id: "a", title: { en: "A" }, categoryIds: ["c1"], imageAssetId: "a" }, { id: "b", title: { en: "B" }, categoryIds: ["c1"], imageAssetId: null }] }} onModel={noop} onProductsChanged={noop} />),
      render(<Checkpoint t={t} kind="catalog" target={target} nonce={1} ready hasItems />),
      render(<OptionsStep t={t} phase="ready" cards={[card("a", { ticked: true }), card("b")]} sections={[{ key: "c1", title: "Burgers" }]} saving={false} error={null} canAdd onTick={noop} onEdit={noop} onMove={noop} onRemove={noop} onAdd={noop} />),
      render(<OffersStep t={t} locale={locale} phase="ready" running={[]} ideas={[{ id: "limited", days: 3, covers: ["x"], save: 0, draft: { productIds: ["a"], discount: { type: "percent", value: 15 }, badge: "limited", title: "3 days: 15% off X", titleAr: "٣ أيام" } }]}
        kept={new Set()} ticked={new Set()} saving={false} failed={false} onRunning={noop} onIdea={noop} />),
      render(<CartStep t={t} form={defaultCart()} modes={["onsite", "delivery", "pickup"]} onChange={noop} />),
      render(<Checkpoint t={t} kind="final" target={target} nonce={1} ready hasItems />),
      render(<PublishStep t={t} skipped={["menu", "media"]} basicsMissing={false} issue="" onGo={noop} />),
      render(<DoneStep t={t} businessId="b1" pageId="p1" url="https://nextap.me/b/griffin" personName="Mona" title="Griffin" />),
      render(<PageStep {...pageProps(locale, { screen: "hours" })} />),
      render(<PageStep {...pageProps(locale, { screen: "style", suggested: ["olive", "ember", "freshprep"], closest: "olive", current: "olive" })} />),
    ];
    expect(html[0]).toContain(t.welcome.title);
    expect(html[0]).toContain(t.uploads.tiles.logo);
    expect(html[0]).toContain(t.uploads.tiles.cover);
    expect(html[0]).toContain(t.uploads.tiles.social);
    expect(html[0]).toContain(t.uploads.tiles.menu);
    expect(html[1]).toContain(t.page.found);
    expect(html[14]).toContain(t.page.hours.title);
    expect(html[15]).toContain(t.page.chooseStyle);
    expect(html[2]).toContain(t.quick.fields.whatsapp);
    expect(html[2]).toContain(t.quick.fields.address);
    expect(html[3]).toContain(t.services.pick);
    expect(html[3]).toContain(t.services.fields.description);
    expect(html[4]).toContain(t.checkpoint.home.title);
    expect(html[4]).toContain('data-testid="site-frame"');
    expect(html[5]).toContain(t.menu.choose);
    expect(html[6]).toContain(t.media.sectionPhotos(locale === "ar" ? "قهوة" : "Coffee"));
    expect(html[6]).toContain(t.media.of(1, 2));
    expect(html[7]).toContain(t.checkpoint.catalog.tabs.item);
    expect(html[8]).toContain(t.options.title);
    expect(html[8]).toContain(t.options.noteSuggested);
    expect(html[9]).toContain(t.offers.ideas.limited);
    expect(html[10]).toContain(t.cart.tax.keep(14));
    expect(html[11]).toContain(t.checkpoint.final.title);
    expect(html[12]).toContain(t.steps.menu);
    expect(html[13]).toContain(t.done.title);
    for (const markup of html) for (const pattern of FORBIDDEN) expect(markup).not.toMatch(pattern);
  });

  it("opens in Arabic copy with the owner's welcome and the mockup's wording", () => {
    const ar = copyFor("ar");
    expect(ar.welcome.title).toBe("أهلاً بيك في NexTap");
    expect(ar.welcome.body).toBe("شكراً إنك اخترتنا. خلّينا نجهّز صفحتك سوا في دقايق.");
    expect(ar.welcome.nameLabel).toBe("اسمك");
    expect(Object.values(ar.groups)).toEqual(["الصفحة الرئيسية", "الكتالوج", "السلة"]);
    expect(Object.values(ar.steps)).toEqual(["صفحتك", "التواصل السريع", "الخدمات", "المعاينة", "المنيو", "الصور", "المعاينة", "الأوبشنز", "العروض", "السلة", "المعاينة", "النشر"]);
    expect(ar.skip).toBe("تخطّي دلوقتي");
    expect(ar.later).toBe("بعدين");
    expect(JSON.stringify(ar)).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("marks photos the AI could not read as failed, never as added, and offers to retry or carry on (Dec 20 run: 503 ai_not_configured)", () => {
    const file = new File(["x"], "shot.png", { type: "image/png" });
    const item = (id: string, state: PhotoItem["state"]): PhotoItem => ({ id, name: `${id}.png`, file, url: `blob:${id}`, state });
    const settled = settleSocialPhotos([item("a", "reading"), item("b", "reading"), item("c", "unusable")], [item("a", "reading"), item("b", "reading")], null, true, { logo: false, cover: false });
    expect(settled.map((entry) => entry.state)).toEqual(["failed", "failed", "unusable"]);
    // no reading and no failure (nothing was sent, or the owner has no AI): added, as before
    expect(settleSocialPhotos([item("a", "reading")], [], null, false, { logo: false, cover: false })[0]!.state).toBe("ready");
    expect(settleSocialPhotos([item("a", "reading")], [item("a", "reading")], null, false, { logo: false, cover: false })[0]!.state).toBe("ready");
    for (const locale of locales) {
      const t = copyFor(locale);
      const html = render(<WelcomeStep t={t} name="Mona" onName={noop} uploads={uploads({ phase: "failed", social: settled })} />).replaceAll("&#x27;", "'");
      expect(html).toContain(t.uploads.state.failed);
      expect(html).toContain('data-photo-state="failed"');
      expect(html).not.toContain(`>${t.uploads.state.ready}<`);
      expect(html).toContain(t.uploads.aiDown);
      expect(html).toContain(t.uploads.retry);
      const quiet = render(<WelcomeStep t={t} name="Mona" onName={noop} uploads={uploads({ phase: "done", social: [item("a", "used")] })} />).replaceAll("&#x27;", "'");
      expect(quiet).not.toContain(t.uploads.aiDown);
    }
    expect(copyFor("ar").uploads.state.failed).toBe("ما قدرناش نقرا الصورة");
    expect(copyFor("en").uploads.state.failed).toBe("Couldn't read this photo");
    // the menu photos fail the same way, and the footer's Continue is not blocked by it
    const menuFailed = render(<WelcomeStep t={copyFor("en")} name="Mona" onName={noop} uploads={uploads({ menuPhase: "failed", menu: [item("m", "failed")] })} />);
    expect(menuFailed.replaceAll("&#x27;", "'")).toContain("Couldn't read this photo");
    expect(footerModel({ ...base, t: copyFor("en"), step: "welcome" }).disabled).toBe(false);
  });

  it("shows the welcome uploads below the name, only the logo and cover tiles below tier 3, and every photo's status", () => {
    const file = new File(["x"], "shot.png", { type: "image/png" });
    const items = [
      { id: "a", name: "a.png", file, url: "blob:a", state: "reading" as const },
      { id: "b", name: "b.png", file, url: "blob:b", state: "used" as const },
      { id: "c", name: "c.png", file, url: "blob:c", state: "unusable" as const, reason: "nothing" as const },
    ];
    const t = copyFor("ar");
    const html = render(<WelcomeStep t={t} name="Mona" onName={noop} uploads={uploads({ social: items })} />);
    expect(html.indexOf(t.welcome.nameLabel)).toBeLessThan(html.indexOf(t.uploads.tiles.logo));
    expect(html).toContain(t.uploads.state.reading);
    expect(html).toContain(t.uploads.state.used);
    expect(html).toContain(`${t.uploads.state.unusable} — ${t.uploads.why.nothing}`);
    expect(html).toContain('data-photo-state="unusable"');
    expect(html.match(/data-tile/g)).toHaveLength(4);
    const basic = render(<WelcomeStep t={t} name="" onName={noop} uploads={uploads({ ai: false })} />);
    expect(basic.match(/data-tile/g)).toHaveLength(2);
    expect(basic).not.toContain(t.uploads.tiles.social);
  });
});

describe("services, options, offers and cart steps", () => {
  const t = copyFor("ar");
  const ticked = normalizeProfileModel({ businessName: "Cafe", language: "ar", contact: { phone: "01000000000", whatsapp: "01011111111" }, services: [cardFor(serviceOptions[0]!, "ar")] }, "rtl");

  it("a service card expands inline only once ticked, and a WhatsApp button shows the main number", () => {
    const html = render(<ServicesStep t={t} locale="ar" model={ticked} options={serviceOptions} writing={new Set()} failed={new Set()} onTick={noop} onAdd={noop} onChange={noop} onRemove={noop} />);
    expect(html.match(/data-ticked="true"/g)).toHaveLength(1);
    expect(html.match(/data-ticked="false"/g)).toHaveLength(1);
    expect(html.match(new RegExp(t.services.fields.description, "g"))).toHaveLength(1);
    expect(html).toContain('value="01011111111"');
    expect(html).toContain(t.services.custom);
    expect(html).toContain(t.services.source.detected);
    // a service the owner added (not one of the offered cards) shows as a ticked card of its own, even before it has a name
    const blank = normalizeProfileModel({ businessName: "Cafe", language: "ar", services: [{ ...cardFor(serviceOptions[0]!, "ar"), id: "svc-custom-1", title: "" }] }, "rtl");
    const own = render(<ServicesStep t={t} locale="ar" model={blank} options={[]} writing={new Set()} failed={new Set()} onTick={noop} onAdd={noop} onChange={noop} onRemove={noop} />);
    expect(own).toContain(t.services.untitled);
    expect(own).toContain(t.services.fields.title);
    expect(own).not.toContain(t.services.none);
  });

  it("a service number equal to the main number is not stored, so the card keeps following it", () => {
    const service = ticked.services[0]!;
    expect(actionOf(service, ticked)).toBe("whatsapp");
    expect(addressShown(service, ticked)).toBe("01011111111");
    expect(withAddress(service, ticked, "01011111111").cta?.address).toBeUndefined();
    expect(withAddress(service, ticked, "01022222222").cta?.address).toBe("01022222222");
    expect(withService(ticked, { ...service, title: "x" }).services).toHaveLength(1);
  });

  it("options and offers start unticked as suggestions, and an empty plan says so", () => {
    const empty = render(<OptionsStep t={t} phase="ready" cards={[]} sections={[]} saving={false} error={null} canAdd={false} onTick={noop} onEdit={noop} onMove={noop} onRemove={noop} onAdd={noop} />);
    expect(empty).toContain(t.options.nothing);
    expect(empty).not.toContain(t.options.own);
    expect(render(<OffersStep t={t} locale="ar" phase="ready" running={[]} ideas={[]} kept={new Set()} ticked={new Set()} saving={false} failed={false} onRunning={noop} onIdea={noop} />)).toContain(t.offers.nothing);
  });

  it("a failed suggestions call says so with Try again, never the endless preparing line or a silent no-suggestions (run 3, P4)", () => {
    const failed = render(<OptionsStep t={t} phase="ready" cards={[]} sections={[]} saving={false} error={null} canAdd={false} suggestions={{ failed: true, retrying: false, onRetry: noop }} onTick={noop} onEdit={noop} onMove={noop} onRemove={noop} onAdd={noop} />);
    expect(failed).toContain(t.options.suggestFailed);
    expect(failed).toContain(t.options.retry);
    expect(failed).not.toContain(t.options.nothing);
    expect(failed).not.toContain(t.options.loading);
    const retrying = render(<OptionsStep t={t} phase="ready" cards={[]} sections={[]} saving={false} error={null} canAdd={false} suggestions={{ failed: false, retrying: true, onRetry: noop }} onTick={noop} onEdit={noop} onMove={noop} onRemove={noop} onAdd={noop} />);
    expect(retrying).toContain(t.options.loading);
    expect(retrying).not.toContain(t.options.nothing);
  });

  it("the cart always asks the service charge (12% default, a note while there are no on-site orders) and delivery only for delivery pages, with the 14% default", () => {
    const render3 = (modes: Array<"onsite" | "delivery" | "pickup">) => render(<CartStep t={t} form={defaultCart()} modes={modes} onChange={noop} />);
    expect(render3(["onsite", "delivery", "pickup"])).toContain(t.cart.delivery.fee);
    expect(render3(["onsite"])).not.toContain(t.cart.delivery.fee);
    expect(render3(["onsite"])).toContain(t.cart.service.ask);
    expect(render3(["delivery", "pickup"])).toContain(t.cart.service.ask);
    expect(render3(["delivery", "pickup"])).toContain(t.cart.service.note);
    expect(render3(["onsite"])).not.toContain(t.cart.service.note);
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

describe("field statuses", () => {
  const tags = copyFor("ar").page.tags;
  const row = (status: "ok" | "unsure" | "empty", fromPhotos = false) => renderToStaticMarkup(
    <FieldRow id="x" label="الاسم" value="س" status={status} tags={tags} fromPhotos={fromPhotos} confirmLabel="تمام" onChange={noop} onConfirm={noop} />);

  it("ok has a normal border and the from-photos tag only when the AI filled it", () => {
    expect(row("ok", true)).toContain("من الصور ✓");
    expect(row("ok", true)).toContain("border border-input");
    expect(row("ok")).not.toContain("من الصور ✓");
    expect(row("ok")).not.toContain("تمام");
  });
  it("unsure has a 2px red border, light red background, its tag and a confirm button", () => {
    const html = row("unsure");
    expect(html).toContain("border-2 border-red-600 bg-red-50");
    expect(html).toContain("مش متأكدين — راجعها");
    expect(html).toContain(">تمام<");
    expect(html).toContain('aria-invalid="true"');
  });
  it("empty has a 2px dashed yellow border, light yellow background and its tag", () => {
    const html = row("empty");
    expect(html).toContain("border-2 border-dashed border-yellow-600 bg-yellow-50");
    expect(html).toContain("املاها انت");
    expect(html).not.toContain(">تمام<");
  });
  it("the page step shows each row by its status, and a red field is flagged while its row is closed", () => {
    const t = copyFor("ar");
    const html = render(<PageStep {...pageProps("ar", { fields: fields({ area: "unsure" }) })} />);
    // the name in both languages is ok, the area is red and closed
    expect(html).toContain('data-row="area" data-field-status="unsure"');
    expect(html).toContain('data-row="name" data-field-status="ok"');
    expect(html).toContain(t.page.tags.unsure);
    expect(html).not.toContain('id="ob-area"');
    expect(html).toMatch(/aria-expanded="false"/);
    // the empty hours are on the next screen
    expect(render(<PageStep {...pageProps("ar", { screen: "hours" })} />)).toContain('data-field-status="empty"');
  });
  it("says where a name came from, and starts the name row open when there is no name yet", () => {
    const t = copyFor("en");
    expect(render(<PageStep {...pageProps("en", { aiFilled: new Set<TextFieldKey>(["nameAr"]) })} />)).toContain(t.page.tags.ok);
    const unnamed = render(<PageStep {...pageProps("en", { model: normalizeProfileModel({ businessName: "", language: "ar" }, "rtl"), fields: fields({ nameAr: "empty", nameEn: "empty" }) })} />);
    expect(unnamed).toContain('id="ob-nameAr"');
    expect(unnamed).toContain('id="ob-nameEn"');
    expect(unnamed).not.toContain('id="ob-area"');
  });
  it("the page step has no tagline, shows the top of the real page, the hours editor and the About section", () => {
    for (const locale of locales) {
      const t = copyFor(locale);
      expect(JSON.stringify(t.page.fields)).not.toMatch(/tagline|جملة تعريفية/i);
      const first = render(<PageStep {...pageProps(locale)} />);
      expect(first).toContain('data-testid="hero-preview"');
      // the hero's box shows the loading label until its page has loaded
      expect(first).toContain(t.styles.loading);
      expect(first).not.toContain('data-field="hours"');
      const html = render(<PageStep {...pageProps(locale, { screen: "hours" })} />);
      expect(html).toContain('data-field="hours"');
      expect(html.match(/data-day=/g)).toHaveLength(7);
      expect(html).toContain(t.page.hours.everyDay);
      expect(html).toContain('data-field="about"');
      expect(html).toContain(t.page.about.title);
      expect(html).toContain(t.page.about.optional);
      expect(html).not.toContain('id="ob-nameAr"');
      expect(html).not.toContain("header-preview");
    }
  });
  it("an empty About is closed with its invitation, and the owner's text shows in the closed line", () => {
    const t = copyFor("ar");
    expect(render(<PageStep {...pageProps("ar", { screen: "hours" })} />)).toContain(t.page.about.summary);
    const written = normalizeProfileModel({ businessName: "Cafe", language: "ar", about: { heading: "قصتنا", body: "بدأنا سنة ٢٠٢٠." } }, "rtl");
    const html = render(<PageStep {...pageProps("ar", { screen: "hours", model: written })} />);
    expect(html).toContain("بدأنا سنة ٢٠٢٠.");
    expect(html).not.toContain(t.page.about.summary);
  });
  it("shows the hours by their status, the AI's read text as a red hint, and a confirm button for a week read from photos", () => {
    const t = copyFor("en");
    const week = withWeek(model(), everyDay({ start: "10:00", end: "00:00" }));
    const hours = (props: Partial<React.ComponentProps<typeof HoursField>>) => render(<HoursField t={t} locale="en" model={model()} status="empty" hint="" onEdit={noop} onConfirm={noop} {...props} />);
    expect(hours({})).toContain(t.page.hours.pickDays);
    expect(hours({})).not.toContain('aria-pressed="true"');
    expect(hours({ hint: "open late on match days" })).toContain("open late on match days");
    const red = hours({ model: week, status: "unsure", hint: "ignored once there is a week" });
    expect(red).toContain("border-2 border-red-600 bg-red-50");
    expect(red).toContain(">Confirm<".replace("Confirm", t.confirmField));
    expect(red).not.toContain("ignored once there is a week");
    // the seven days and "Every day"
    expect(red.match(/aria-pressed="true"/g)).toHaveLength(8);
    expect(red).toContain('value="10:00"');
    expect(red).toContain("Closes after midnight");
    const ok = hours({ model: week, status: "ok" });
    expect(ok).not.toContain(">" + t.confirmField + "<");
  });
  it("the quick step has one phone, one WhatsApp, the Wi-Fi only with a plan that has it, and no extra numbers", () => {
    for (const locale of locales) {
      const t = copyFor(locale);
      const props = { t, values, fields: fields(), aiFilled: new Set<TextFieldKey>(), extras: { instapay: [], vodafone: "", links: [] }, wifi: { ssid: "Cafe", password: "" }, onWifi: noop, onExtras: noop, onEdit: noop, onConfirm: noop };
      const html = render(<QuickStep {...props} />);
      expect(html).toContain('id="ob-phone"');
      expect(html).toContain('id="ob-whatsapp"');
      expect(html).toContain('id="ob-wifi-name"');
      expect(html).toContain('value="Cafe"');
      expect(html).toContain(t.quick.fields.link);
      expect(html).not.toContain("data-list=\"mobiles\"");
      expect(html).not.toContain("data-list=\"landlines\"");
      expect(html).not.toContain("data-list=\"extraWhatsapp\"");
      expect(html.match(/inputMode="tel"/gi)).toHaveLength(3); // phone, WhatsApp, Vodafone Cash
      expect(render(<QuickStep {...props} wifi={null} />)).not.toContain("ob-wifi-name");
    }
  });
  it("shows the chosen style locked, and otherwise the suggestions first without ever mounting every style", () => {
    const t = copyFor("en");
    const fixed = render(<PageStep {...pageProps("en", { screen: "style", fixed: "olive", current: "olive" })} />);
    expect(fixed).toContain(t.page.fixedStyle);
    expect(fixed.match(/data-template=/g)).toHaveLength(1);
    expect(fixed).toContain(t.styles.full);
    expect(fixed).not.toContain(t.styles.search);
    expect(fixed).not.toContain("data-colour=");
    const none = render(<PageStep {...pageProps("en", { screen: "style" })} />);
    expect(none.match(/data-colour=/g)).toHaveLength(6);
    expect(none.match(/data-style=/g)).toHaveLength(5);
    // the carousel's previous, current and next, and the strip's: never one frame per style
    expect(none.match(/site-thumb/g)!.length).toBeLessThan(10);
    expect(siteTemplates.length).toBeGreaterThan(30);
    const three = render(<PageStep {...pageProps("en", { screen: "style", suggested: ["olive", "ember", "freshprep"], closest: "olive", current: "olive" })} />);
    expect([...three.matchAll(/data-style="([a-z]+)"/g)].slice(0, 3).map((match) => match[1])).toEqual(["olive", "ember", "freshprep"]);
    expect(three).toContain(t.styles.closest);
    expect(three).toContain(t.styles.forYou);
    expect(three).not.toContain("data-mood=");
    // a style picked outside the suggestions opens its own colour, with that colour's moods
    const picked = render(<PageStep {...pageProps("en", { screen: "style", suggested: ["olive"], closest: "olive", current: "espresso" })} />);
    expect(picked).toContain('data-mood="all"');
    expect(picked).not.toContain(t.styles.closest);
  });
});

describe("footer, skipping and publish", () => {
  const model = (step: Step, extra: Partial<FooterInput> = {}) => footerModel({ ...base, t: copyFor("ar"), step, ...extra });
  const footer = (step: Step, extra: Partial<FooterInput> = {}) => renderToStaticMarkup(<WizardFooter model={model(step, extra)} onPrimary={noop} onSkip={noop} />);

  it("disables Continue on a page screen while its field is red, with the red hint, and asks for a style on the last", () => {
    const t = copyFor("ar");
    const red = model("page", { screen: "name", pageReds: 1 });
    expect(red.disabled).toBe(true);
    expect(red.hint).toBe(t.page.reviewRed);
    expect(footer("page", { screen: "hours", pageReds: 1 })).toMatch(/text-red-800[^>]*>راجع اللي متعلّم بالأحمر الأول/);
    expect(model("page", { screen: "name" })).toMatchObject({ kind: "next", label: "كمّل: المواعيد", disabled: false });
    expect(model("page", { screen: "hours" })).toMatchObject({ kind: "next", label: "كمّل: الشكل", disabled: false });
    expect(model("page", { screen: "style", templateReady: false })).toMatchObject({ disabled: true, hint: t.page.needStyle });
    expect(model("page", { screen: "style" })).toMatchObject({ disabled: false, hint: "", kind: "template", label: t.styles.use, note: t.styles.once });
    expect(footer("page", { screen: "style" })).toContain(t.styles.once);
    expect(model("page", { screen: "style", templateChosen: true })).toMatchObject({ kind: "next", label: "كمّل: التواصل السريع" });
    expect(model("quick", { quickReds: 2 })).toMatchObject({ disabled: true, hint: t.quick.reviewRed });
    expect(model("cart", { cartBad: true })).toMatchObject({ disabled: true, hint: t.cart.bad });
  });

  it("waits for the photos on the welcome step, and needs the owner's name", () => {
    const t = copyFor("ar");
    expect(model("welcome")).toMatchObject({ kind: "welcome", disabled: false, label: "كمّل: صفحتك" });
    expect(model("welcome", { name: " " }).disabled).toBe(true);
    expect(model("welcome", { reading: true })).toMatchObject({ disabled: true, hint: t.welcome.reading });
  });

  it("offers a quiet skip on every step that has something to fill, none on a preview or done, and 'later' on publish", () => {
    for (const step of STEPS) {
      const shows = !isCheckpoint(step) && step !== "done";
      expect(model(step).showSkip).toBe(shows);
      const html = footer(step);
      expect(html.includes("تخطّي دلوقتي")).toBe(shows && step !== "publish");
      expect(html.includes("بعدين")).toBe(step === "publish");
    }
    expect(STEPS.filter(isCheckpoint)).toEqual(["home_check", "catalog_check", "final_check"]);
  });

  it("records skipped steps once and clears them when the step is completed", () => {
    const skipped = withSkipped(withSkipped([], "menu"), "menu");
    expect(skipped).toEqual(["menu"]);
    expect(withSkipped(skipped, "media")).toEqual(["menu", "media"]);
    expect(withoutSkipped(["menu", "media"], "menu")).toEqual(["media"]);
  });

  it("puts the publish button on the publish step only", () => {
    const t = copyFor("ar");
    for (const step of STEPS) {
      const html = footer(step);
      expect(html.includes('data-footer="publish"')).toBe(step === "publish");
      expect(html.includes(t.publish.action)).toBe(step === "publish");
    }
    expect(model("publish", { basicsMet: false }).disabled).toBe(true);
  });

  it("names the next step on the Continue button", () => {
    expect(model("quick").label).toBe("كمّل: الخدمات");
    expect(model("final_check").label).toBe("كمّل: النشر");
    expect(footerModel({ ...base, t: copyFor("en"), step: "quick" }).label).toBe("Continue: Services");
    expect(footerModel({ ...base, steps: visibleSteps(false, true), t: copyFor("en"), step: "home_check" }).label).toBe("Continue: Preview");
  });
});

describe("confirm sheets", () => {
  const on = { confirm: noop, cancel: noop, review: noop, without: noop, publish: noop };
  const body = (sheet: { title: string; body: string; actions: Parameters<typeof ConfirmBody>[0]["actions"] }) => renderToStaticMarkup(<ConfirmBody {...sheet} />);

  it("template sheet asks to lock in the chosen style with Confirm and Cancel", () => {
    const html = body(templateSheet(copyFor("ar"), "Olive", false, on));
    expect(html).toContain("تثبّت شكل Olive؟");
    // the choice is one-time for the owner; NexTap can change it
    expect(html).toContain("هتكمّل بالشكل ده. بتختاره مرة واحدة، وبعد كده NexTap بس يقدر يغيّره.");
    expect(html).toContain(">تأكيد<");
    expect(html).toContain(">إلغاء<");
  });

  it("publish sheet shows the page address and Publish when nothing is red", () => {
    const html = body(publishSheet(copyFor("ar"), { reds: 0, url: "nextap.me/griffin", busy: false }, on));
    expect(html).toContain("ننشر صفحتك؟");
    expect(html).toContain("هتظهر للعملاء على nextap.me/griffin، وتقدر تعدّل أي حاجة بعد النشر.");
    expect(html).toContain(">انشر<");
    expect(html).not.toContain("انشر من غيرهم");
    expect(body(publishSheet(copyFor("en"), { reds: 0, url: "nextap.me/griffin", busy: false }, on))).toContain("Publish your page?");
  });

  it("publish sheet with red fields says how many and offers Review or Publish without them, never a plain publish", () => {
    const sheet = publishSheet(copyFor("ar"), { reds: 3, url: "x", busy: false }, on);
    const html = body(sheet);
    expect(html).toContain("فيه 3 حقول لسه مش متأكدين منها.");
    expect(html).toContain(">راجعهم<");
    expect(html).toContain(">انشر من غيرهم<");
    expect(sheet.actions.map((action) => action.label)).not.toContain(">انشر<");
    expect(sheet.actions.map((action) => action.label)).not.toContain("انشر");
    expect(publishSheet(copyFor("ar"), { reds: 1, url: "x", busy: false }, on).body).toBe("فيه حقل واحد لسه مش متأكدين منه.");
  });

  it("each button runs its own handler", () => {
    const calls: string[] = [];
    const sheet = publishSheet(copyFor("en"), { reds: 2, url: "", busy: false }, { ...on, review: () => calls.push("review"), without: () => calls.push("without"), cancel: () => calls.push("cancel") });
    sheet.actions.forEach((action) => action.onPress());
    expect(calls).toEqual(["review", "without", "cancel"]);
  });
});

describe("steps, tiers and top bar", () => {
  it("has the catalog steps only with a catalog and the cart only with ordering and a catalog", () => {
    expect(visibleSteps(true, true)).toEqual([...STEPS]);
    expect(visibleSteps(false, true)).toEqual(["welcome", "page", "quick", "services", "home_check", "final_check", "publish", "done"]);
    expect(visibleSteps(true, false)).not.toContain("cart");
    expect(visibleSteps(true, false)).toContain("options");
    expect(stepperSteps(visibleSteps(true, true))).toEqual(["page", "quick", "services", "home_check", "menu", "media", "catalog_check", "options", "offers", "cart"]);
    expect(stepperSteps(visibleSteps(false, true))).toEqual(["page", "quick", "services", "home_check"]);
    expect(stepperSteps(visibleSteps(true, false))).toEqual(["page", "quick", "services", "home_check", "menu", "media", "catalog_check", "options", "offers"]);
    expect(visibleSteps(true, true)[0]).toBe("welcome");
    expect(visibleSteps(true, true).at(-1)).toBe("done");
  });

  const bar = (step: Step, extra: { brand?: { templateId: string; name: string; logoUrl: string } | null; steps?: readonly Step[]; locale?: Locale } = {}) => {
    const steps = extra.steps ?? visibleSteps(true, true);
    return renderToStaticMarkup(<TopBar t={copyFor(extra.locale ?? "ar")} locale={extra.locale ?? "ar"} step={step} stepper={stepperSteps(steps)} reachable={steps} showBack={step !== "welcome"} onBack={noop} onStep={noop} onToggleLocale={noop} brand={extra.brand ?? null} />);
  };

  it("shows the page's three parts with a segment per step and the current step's name and count, and no stepper on welcome, publish or done", () => {
    const t = copyFor("ar");
    const page = bar("quick");
    expect(page).toContain('aria-current="step"');
    for (const label of Object.values(t.groups)) expect(page).toContain(label);
    // the page step counts as its three screens
    expect(page.match(/data-step-bar=/g)).toHaveLength(12);
    expect(page).toContain(`${t.steps.quick} · ${t.stepCount(4, 12)}`);
    expect(page).toContain(t.saved);
    expect(page).toContain(`aria-label="${t.back}"`);
    for (const step of ["welcome", "final_check", "publish", "done"] as const) expect(bar(step)).not.toContain("<nav");
    expect(bar("welcome")).not.toContain(`aria-label="${t.back}"`);
    expect(bar("quick", { steps: visibleSteps(false, true) }).match(/data-group=/g)).toHaveLength(1);
  });

  it("only lets the owner step back to an earlier part from the stepper", () => {
    // on the quick actions step the Home page part is open; the Catalog and Cart parts are not
    expect(bar("quick", { locale: "en" }).match(/<button type="button" disabled=""/g)).toHaveLength(2);
    expect(bar("menu").match(/<button type="button" disabled=""/g)).toHaveLength(1);
    expect(bar("cart").match(/<button type="button" disabled=""/g)).toBeNull();
  });

  it("flips into the template's main colour with the logo circle and business name once the template is confirmed", () => {
    const t = copyFor("ar");
    const html = bar("quick", { brand: { templateId: "olive", name: "Griffin Café", logoUrl: "" } });
    expect(html).toContain('data-branded="true"');
    expect(html).toContain("ob-flip");
    expect(html).toContain("Griffin Café");
    expect(html).toMatch(/background-color:#[0-9a-f]{6}/i);
    expect(html).not.toContain(t.saved);
  });
});

describe("progress and Home", () => {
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

  it("opens the wizard only for pages that are neither finished nor published, and offers resume for the rest", () => {
    const open = normalizeProgress({ step: "page", completedAt: null, published: false });
    const live = normalizeProgress({ step: "page", completedAt: null, published: true });
    const done = normalizeProgress({ step: "done", completedAt: "2026-12-20T00:00:00Z", published: true });
    expect(wizardIsDue(open)).toBe(true);
    expect(wizardIsDue(live)).toBe(false);
    expect(wizardIsDue(done)).toBe(false);
    expect(wizardIsDue(null)).toBe(false);
    expect(resumeCardIsDue(live)).toBe(true);
    expect(resumeCardIsDue(open)).toBe(false);
    expect(resumeCardIsDue(done)).toBe(false);
    expect(resumeCardIsDue(normalizeProgress({ step: "welcome", published: true }))).toBe(false);
  });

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
    // "مقفول" is the plain word for a closed day on the hours screen (design: onboarding-first-screens), not a locked-feature line
    const text = JSON.stringify({ ...t, page: { ...t.page, hours: { ...t.page.hours, closed: "" } } }, (_key, value) => (typeof value === "function" ? value("x", 2) : value));
    for (const pattern of FORBIDDEN) expect(text).not.toMatch(pattern);
  });
});

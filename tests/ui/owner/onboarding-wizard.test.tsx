// Covers the owner onboarding wizard: every step in Arabic and English, field status looks, the page step's disabled
// Continue, the confirm sheets (template and publish with red fields), skipping, publish only on the last step, no photos
// step below tier 3, the top bar flip, the Home checklist, and no filler copy.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { ConfirmBody } from "@/apps/owner/screens/onboarding/confirm-sheet";
import { FieldRow } from "@/apps/owner/screens/onboarding/field-row";
import { footerModel, WizardFooter, type FooterInput } from "@/apps/owner/screens/onboarding/footer";
import { Checklist, resumeCardIsDue, wizardIsDue } from "@/apps/owner/screens/onboarding/home-cards";
import { publishSheet, templateSheet } from "@/apps/owner/screens/onboarding/sheets";
import { ContactStep } from "@/apps/owner/screens/onboarding/steps/contact";
import { DoneStep } from "@/apps/owner/screens/onboarding/steps/done";
import { MediaStep } from "@/apps/owner/screens/onboarding/steps/media";
import { MenuStep } from "@/apps/owner/screens/onboarding/steps/menu";
import { PageStep } from "@/apps/owner/screens/onboarding/steps/page";
import { PhotosStep } from "@/apps/owner/screens/onboarding/steps/photos";
import { PublishStep } from "@/apps/owner/screens/onboarding/steps/publish";
import { WelcomeStep } from "@/apps/owner/screens/onboarding/steps/welcome";
import { TopBar } from "@/apps/owner/screens/onboarding/top-bar";
import { stepperSteps, visibleSteps } from "@/apps/owner/screens/onboarding/use-onboarding";
import { emptyStatuses, normalizeProgress, STEPS, withoutSkipped, withSkipped, type FieldStatuses, type Locale, type Step, type TextFieldKey } from "@/apps/owner/screens/onboarding/types";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";

const noop = () => undefined;
const locales: Locale[] = ["ar", "en"];
const render = (node: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
const values: Record<TextFieldKey, string> = { nameAr: "جريفين كافيه", nameEn: "Griffin Café", tagline: "قهوة مختصة", area: "", phone: "01000000000", address: "", hours: "" };
const fields = (change: Partial<FieldStatuses> = {}): FieldStatuses => ({ ...emptyStatuses(), nameAr: "ok", nameEn: "ok", tagline: "unsure", phone: "unsure", whatsapp: "unsure", ...change });
const model = () => normalizeProfileModel({ businessName: "Cafe", language: "ar" }, "rtl");
const base: Omit<FooterInput, "t" | "step"> = {
  steps: visibleSteps(true, true), name: "Mona", phase: "idle", hasPhotos: true, pageReds: 0, contactReds: 0, templateReady: true, templateChosen: false, basicsMet: true, busy: false,
};
const FORBIDDEN = [/set by the NexTap team/i, /written by the team/i, /locked/i, /الفريق/, /مقفول/, /team when your account/i];

describe("wizard steps render in Arabic and English", () => {
  it.each(locales)("renders every step in %s", (locale) => {
    const t = copyFor(locale);
    const ctx = { businessId: "b1", pageId: "p1", locale };
    const html = [
      render(<WelcomeStep t={t} name="Mona" onName={noop} />),
      render(<PhotosStep t={t} phase="idle" social={[]} logo={null} cover={null} onSocial={noop} onRemoveSocial={noop} onLogo={noop} onCover={noop} onClear={noop} onManual={noop} />),
      render(<PageStep t={t} locale={locale} values={values} fields={fields()} aiFilled={new Set<TextFieldKey>(["nameAr"])} personName="Mona" foundByAi templateId="olive" logoUrl="" coverUrl=""
        suggested={["olive", "ember", "freshprep"]} picked={null} fixed={null} onEdit={noop} onConfirm={noop} onPick={noop} />),
      render(<ContactStep t={t} values={values} fields={fields()} aiFilled={new Set()} templateId="olive" way="whatsapp" onWay={noop} onEdit={noop} onConfirm={noop} />),
      render(<MenuStep t={t} ctx={ctx} aiAvailable onSaved={noop} />),
      render(<MediaStep t={t} ctx={ctx} aiAvailable model={model()} products={[{ imageAssetId: "a" }, { imageAssetId: null }]} onModel={noop} onProductsChanged={noop} />),
      render(<PublishStep t={t} skipped={["menu", "media"]} basicsMissing={false} issue="" onGo={noop} />),
      render(<DoneStep t={t} businessId="b1" pageId="p1" url="https://nextap.me/b/griffin" personName="Mona" title="Griffin" />),
    ];
    expect(html[0]).toContain(t.welcome.title);
    expect(html[1]).toContain(t.photos.tiles.social);
    expect(html[1]).toContain(t.photos.tiles.logo);
    expect(html[1]).toContain(t.photos.tiles.cover);
    expect(html[2]).toContain(t.page.found("Mona"));
    expect(html[2]).toContain(t.page.chooseStyle);
    expect(html[3]).toContain(t.contact.howBook);
    expect(html[4]).toContain(t.menu.choose);
    expect(html[5]).toContain(t.media.rows.items);
    expect(html[5]).toContain(t.media.of(1, 2));
    expect(html[6]).toContain(t.steps.menu);
    expect(html[7]).toContain(t.done.title);
    for (const markup of html) for (const pattern of FORBIDDEN) expect(markup).not.toMatch(pattern);
  });

  it("opens in Arabic copy with the owner's welcome and the mockup's wording", () => {
    const ar = copyFor("ar");
    expect(ar.welcome.title).toBe("أهلاً بيك في NexTap");
    expect(ar.welcome.body).toBe("شكراً إنك اخترتنا. خلّينا نجهّز صفحتك سوا في دقايق.");
    expect(ar.welcome.nameLabel).toBe("اسمك");
    expect(Object.values(ar.steps)).toEqual(["صورك", "صفحتك", "التواصل", "المنيو", "الصور", "النشر"]);
    expect(ar.skip).toBe("تخطّي دلوقتي");
    expect(JSON.stringify(ar)).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("shows the thumbnails' status words and why a photo was not usable", () => {
    const file = new File(["x"], "shot.png", { type: "image/png" });
    const items = [
      { id: "a", name: "a.png", file, url: "blob:a", state: "reading" as const },
      { id: "b", name: "b.png", file, url: "blob:b", state: "used" as const },
      { id: "c", name: "c.png", file, url: "blob:c", state: "unusable" as const, reason: "nothing" as const },
    ];
    const t = copyFor("ar");
    const html = render(<PhotosStep t={t} phase="done" social={items} logo={null} cover={null} onSocial={noop} onRemoveSocial={noop} onLogo={noop} onCover={noop} onClear={noop} onManual={noop} />);
    expect(html).toContain(t.photos.state.reading);
    expect(html).toContain(t.photos.state.used);
    expect(html).toContain(`${t.photos.state.unusable} — ${t.photos.why.nothing}`);
    expect(html).toContain('data-photo-state="unusable"');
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
  it("the page step shows each field by its status", () => {
    const t = copyFor("ar");
    const html = render(<PageStep t={t} locale="ar" values={values} fields={fields({ area: "empty", tagline: "unsure" })} aiFilled={new Set()} personName="" foundByAi={false} templateId={null}
      logoUrl="" coverUrl="" suggested={[]} picked={null} fixed={null} onEdit={noop} onConfirm={noop} onPick={noop} />);
    expect(html.match(/data-field-status="unsure"/g)).toHaveLength(1);
    expect(html.match(/data-field-status="empty"/g)).toHaveLength(1);
    expect(html.match(/data-field-status="ok"/g)).toHaveLength(2);
  });
  it("shows the chosen template fixed, and every template when there are no suggestions", () => {
    const t = copyFor("en");
    const common = { t, locale: "en" as const, values, fields: fields(), aiFilled: new Set<TextFieldKey>(), personName: "", foundByAi: false, templateId: "olive", logoUrl: "", coverUrl: "", picked: null, onEdit: noop, onConfirm: noop, onPick: noop };
    const fixed = render(<PageStep {...common} suggested={[]} fixed="olive" />);
    expect(fixed).toContain(t.page.fixedStyle);
    expect(fixed.match(/data-template=/g)).toHaveLength(1);
    expect(fixed).not.toContain('role="tablist"');
    expect(render(<PageStep {...common} suggested={[]} fixed={null} />)).toContain('role="tablist"');
    const three = render(<PageStep {...common} suggested={["olive", "ember", "freshprep"]} fixed={null} />);
    expect(three).toContain(t.page.chooseAnother);
    expect(three).not.toContain('role="tablist"');
  });
});

describe("footer, skipping and publish", () => {
  const model = (step: Step, extra: Partial<FooterInput> = {}) => footerModel({ ...base, t: copyFor("ar"), step, ...extra });

  it("disables Continue on the page step while a field is red, with the red hint, and until a style is picked", () => {
    const t = copyFor("ar");
    const red = model("page", { pageReds: 1 });
    expect(red.disabled).toBe(true);
    expect(red.hint).toBe(t.page.reviewRed);
    expect(renderToStaticMarkup(<WizardFooter model={red} t={t} onPrimary={noop} onSkip={noop} />)).toMatch(/text-red-800[^>]*>راجع اللي متعلّم بالأحمر الأول/);
    expect(model("page", { templateReady: false })).toMatchObject({ disabled: true, hint: t.page.needStyle });
    expect(model("page")).toMatchObject({ disabled: false, hint: "", kind: "template" });
    expect(model("page", { templateChosen: true }).kind).toBe("next");
    expect(model("contact", { contactReds: 2 })).toMatchObject({ disabled: true, hint: t.contact.reviewRed });
  });

  it("offers a quiet skip on every step except done", () => {
    const t = copyFor("ar");
    for (const step of STEPS) {
      const footer = model(step);
      expect(footer.showSkip).toBe(step !== "done");
      const html = renderToStaticMarkup(<WizardFooter model={footer} t={t} onPrimary={noop} onSkip={noop} />);
      expect(html.includes("تخطّي دلوقتي")).toBe(step !== "done");
    }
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
      const html = renderToStaticMarkup(<WizardFooter model={model(step)} t={t} onPrimary={noop} onSkip={noop} />);
      expect(html.includes('data-footer="publish"')).toBe(step === "publish");
      expect(html.includes(t.publish.action)).toBe(step === "publish");
    }
    expect(model("publish", { basicsMet: false }).disabled).toBe(true);
  });

  it("names the next step on the Continue button", () => {
    expect(model("contact").label).toBe("كمّل: المنيو");
    expect(footerModel({ ...base, t: copyFor("en"), step: "contact" }).label).toBe("Continue: Menu");
  });
});

describe("confirm sheets", () => {
  const on = { confirm: noop, cancel: noop, review: noop, without: noop, publish: noop };
  const body = (sheet: { title: string; body: string; actions: Parameters<typeof ConfirmBody>[0]["actions"] }) => renderToStaticMarkup(<ConfirmBody {...sheet} />);

  it("template sheet asks to lock in the chosen style with Confirm and Cancel", () => {
    const html = body(templateSheet(copyFor("ar"), "Olive", false, on));
    expect(html).toContain("تثبّت شكل Olive؟");
    expect(html).toContain("هتكمّل بالشكل ده. لو حبيت تغيّره بعدين، ارجع للخطوة دي.");
    expect(html).toContain(">تأكيد<");
    expect(html).toContain(">إلغاء<");
  });

  it("publish sheet shows the page address and Publish when nothing is red", () => {
    const html = body(publishSheet(copyFor("ar"), { reds: 0, url: "nextap.me/griffin", busy: false }, on));
    expect(html).toContain("ننشر صفحتك؟");
    expect(html).toContain("هتظهر للزباين على nextap.me/griffin، وتقدر تعدّل أي حاجة بعد النشر.");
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
  it("skips the photos step below tier 3, with no photos label in the stepper", () => {
    expect(visibleSteps(false, true)).not.toContain("photos");
    expect(visibleSteps(true, true)).toContain("photos");
    expect(stepperSteps(visibleSteps(false, true))).toEqual(["page", "contact", "menu", "media", "publish"]);
    expect(stepperSteps(visibleSteps(true, false))).toEqual(["photos", "page", "contact", "media", "publish"]);
    expect(visibleSteps(true, true)[0]).toBe("welcome");
    expect(visibleSteps(true, true).at(-1)).toBe("done");
  });

  it("shows the stepper with the current step marked, and none on welcome", () => {
    const t = copyFor("ar");
    const bar = (step: Step, brand: { templateId: string; name: string; logoUrl: string } | null = null) => renderToStaticMarkup(
      <TopBar t={t} locale="ar" step={step} stepper={stepperSteps(visibleSteps(true, true))} reachable={visibleSteps(true, true)} showBack={step !== "welcome"} onBack={noop} onStep={noop} onToggleLocale={noop} brand={brand} />);
    const page = bar("page");
    expect(page).toContain('aria-current="step"');
    for (const label of Object.values(t.steps)) expect(page).toContain(label);
    expect(page).toContain(t.saved);
    expect(page).toContain(`aria-label="${t.back}"`);
    expect(bar("welcome")).not.toContain("<nav");
    expect(bar("welcome")).not.toContain(`aria-label="${t.back}"`);
  });

  it("only lets the owner step back to earlier steps from the stepper", () => {
    const t = copyFor("en");
    const html = renderToStaticMarkup(<TopBar t={t} locale="en" step="contact" stepper={stepperSteps(visibleSteps(true, true))} reachable={visibleSteps(true, true)} showBack onBack={noop} onStep={noop} onToggleLocale={noop} brand={null} />);
    // photos, page and contact (current) can be tapped; menu, media and publish are disabled
    expect(html.match(/<button type="button" disabled=""/g)).toHaveLength(3);
  });

  it("flips into the template's main colour with the logo circle and business name once the template is confirmed", () => {
    const t = copyFor("ar");
    const html = renderToStaticMarkup(<TopBar t={t} locale="ar" step="contact" stepper={stepperSteps(visibleSteps(true, true))} reachable={visibleSteps(true, true)} showBack onBack={noop} onStep={noop}
      onToggleLocale={noop} brand={{ templateId: "olive", name: "Griffin Café", logoUrl: "" }} />);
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
    const text = JSON.stringify(copyFor(locale), (_key, value) => (typeof value === "function" ? value("x", 2) : value));
    for (const pattern of FORBIDDEN) expect(text).not.toMatch(pattern);
  });
});

// Owns the loaded wizard: the top bar, the step on screen, the footer and the two confirm sheets, and what each press of the footer
// does (saving a step's own work before moving on). The steps are welcome (name and uploads), page, quick actions, services, a home page
// preview, menu, photos, a catalog preview, options, offers, cart (with ordering), a final preview, publish and done. Excludes loading
// (onboarding-screen.tsx), the state (use-onboarding.ts) and each step's layout (steps/*.tsx).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { imageUrl, type EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { pathFor } from "@/apps/owner/ui";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import { cartProblem, readCart, writeCart, type CartForm } from "./cart";
import { ConfirmSheet } from "./confirm-sheet";
import { copyFor } from "./copy";
import { contactMinimumMet, missingWithoutReds, PAGE_FIELDS, QUICK_FIELDS, readField, statusOf } from "./fields";
import { footerModel, WizardFooter } from "./footer";
import { resumePhotosOf } from "./resume";
import { readExtras, writeExtras, type QuickExtras } from "./quick-actions";
import { publishSheet, templateSheet } from "./sheets";
import { CartStep } from "./steps/cart";
import { Checkpoint, type CheckpointKind } from "./steps/checkpoint";
import { DoneStep } from "./steps/done";
import { MediaStep } from "./steps/media";
import { MenuStep } from "./steps/menu";
import { OffersStep } from "./steps/offers";
import { OptionsStep } from "./steps/options";
import { PageStep } from "./steps/page";
import { PublishStep, pendingSteps } from "./steps/publish";
import { QuickStep } from "./steps/quick";
import { ServicesStep } from "./steps/services";
import { WelcomeStep, type Uploads } from "./steps/welcome";
import { SCREEN_FIELDS } from "./page-screens";
import type { StyleList } from "./steps/style";
import { forYouStyles } from "./style-colours";
import { readWifi, writeWifi } from "./wifi";
import { StylePreview } from "./template-preview";
import { TopBar } from "./top-bar";
import { stepperSteps, type Onboarding } from "./use-onboarding";
import { useOffersStep } from "./use-offers";
import { useOptionsStep } from "./use-options";
import { usePhotoIntake } from "./use-photo-intake";
import { useOrderTimesNotice } from "../live-editor/order-times-notice";
import { OrderTimesSheet } from "./order-times-sheet";
import { previewKeys, usePreviewNonce } from "./use-preview-nonce";
import { useBrowserPreview, type DrawOptions } from "./browser-preview";
import { useServicesStep } from "./use-services";
import type { Locale, Step, TextFieldKey } from "./types";

type Sheet = "template" | "publish" | null;
const CHECKPOINTS: Partial<Record<Step, CheckpointKind>> = { home_check: "home", catalog_check: "catalog", final_check: "final" };

type Props = { ob: Onboarding; model: ProfileModel; businessId: string; pageId: string; locale: Locale; setLocale: (value: Locale) => void };

export function Wizard({ ob, model, businessId, pageId, locale, setLocale }: Props) {
  const navigate = useNavigate();
  const t = copyFor(locale);
  const { step } = ob;
  const [sheet, setSheet] = useState<Sheet>(null);
  const [full, setFull] = useState<(StyleList & { index: number }) | null>(null);
  const [extrasState, setExtras] = useState<QuickExtras | null>(null);
  const [cartState, setCart] = useState<CartForm | null>(null);
  /** Rows the menu step has read and not imported yet. */
  const [menuPending, setMenuPending] = useState(0);
  const [changingTimes, setChangingTimes] = useState(false);
  // Before the Publish that starts ordering times, one short notice; "Change the times" opens the order types window here.
  const timesNotice = useOrderTimesNotice({ businessId, pageId, locale, flush: ob.draft.flush, onChangeTimes: () => setChangingTimes(true) });
  const aiAvailable = ob.progress?.aiAvailable ?? false;
  const language = model.language === "en" ? "en" : "ar";
  const ctx: EditorContext = useMemo(() => ({ businessId, pageId, locale }), [businessId, pageId, locale]);
  // the previews open in the wizard's language (and draw again when it changes, since their address names it)
  const target = useMemo(() => ({ businessId, pageId, viewer: locale }), [businessId, pageId, locale]);
  const exit = () => navigate(pathFor(businessId, pageId, "overview"));

  const intake = usePhotoIntake({
    businessId, pageId, businessAlt: model.businessName, ai: aiAvailable, restored: ob.progress?.resume.photos,
    // a fresh page is written Arabic first with English second (fields.ts withBilingualPage), so the brand route writes the About that way
    arabicFirst: !model.businessName.trim() || model.language === "ar",
    onLogo: (logo) => ob.update((current) => ({ ...current, logo })),
    onCover: (cover) => ob.update((current) => ({ ...current, cover })),
    onResult: ob.applyIntake, onMenu: ob.setMenuReading,
  });
  // The tiles' photo names and statuses go to the progress save, so a reload brings them back (resume.ts).
  const { setPhotos } = ob;
  useEffect(() => { setPhotos(resumePhotosOf({ logo: intake.logo, cover: intake.cover, social: intake.social, menu: intake.menu })); }, [setPhotos, intake.logo, intake.cover, intake.social, intake.menu]);
  // Each frame loads again only when what it shows changed (use-preview-nonce.ts): the hero and the full previews, and apart from them the style cards.
  // The previews are drawn in the browser from the draft held here (browser-preview.ts), so a preview needs no save first; while the
  // drawing code and context load, or after a failure, the frames load the Worker's preview, which shows the saved draft.
  const browser = useBrowserPreview({ active: step === "page" || step in CHECKPOINTS, model, businessId, pageId });
  const drawRef = useRef(browser.draw);
  drawRef.current = browser.draw;
  const viewerRef = useRef(locale);
  viewerRef.current = locale;
  const drawLatest = useCallback((options?: DrawOptions) => drawRef.current({ viewer: viewerRef.current, ...options }), []);
  const draw = browser.ready ? drawLatest : null;
  // while the drawing loads the frames wait (no Worker load to be thrown away); after a failure or a slow load they load the Worker's preview
  const waiting = browser.pending;
  const noSave = useCallback(() => Promise.resolve(), []);
  const keys = useMemo(() => previewKeys(model), [model]);
  const preview = usePreviewNonce((step === "page" && ob.screen === "name") || step in CHECKPOINTS, keys.page, browser.ready ? noSave : ob.flush);
  const cards = usePreviewNonce(step === "page" && ob.screen === "style", keys.cards, browser.ready ? noSave : ob.flush);
  const services = useServicesStep({ businessId, pageId, model, suggestion: ob.suggestion, update: ob.update });
  const options = useOptionsStep({ ctx, active: step === "options", language, ahead: step === "media" || step === "catalog_check" });
  const offers = useOffersStep({ ctx, active: step === "offers" });

  const values = useMemo(() => Object.fromEntries([...PAGE_FIELDS, ...QUICK_FIELDS].map((key) => [key, readField(model, key, statusOf(ob.fields, key))])) as Record<TextFieldKey, string>, [model, ob.fields]);
  const extras = extrasState ?? readExtras(model);
  const cart = cartState ?? readCart(model);
  const stepper = stepperSteps(ob.steps);
  const displayName = (locale === "ar" ? values.nameAr || values.nameEn : values.nameEn || values.nameAr) || model.businessName;
  const brand = ob.templateChosen && ob.chosenTemplate && step !== "welcome"
    ? { templateId: ob.chosenTemplate, name: displayName, logoUrl: imageUrl(ctx, model.logo.mediaAssetId ? model.logo : null) } : null;
  const busy = ob.busy || options.saving || offers.saving;
  // The style looked at: the chosen one, else the one picked, else the first suggested. "Use this style" takes the one on screen.
  const closest = ob.suggestion?.templateChoice?.closest ?? null;
  const looked = ob.chosenTemplate ?? ob.picked ?? forYouStyles(ob.suggested, closest)[0]!;
  const screenReds = ob.pageReds.filter((key) => (SCREEN_FIELDS[ob.screen] as readonly TextFieldKey[]).includes(key)).length;
  const footer = footerModel({
    t, step, screen: ob.screen, steps: ob.steps, name: ob.personName, reading: intake.reading, pageReds: screenReds, quickReds: ob.quickReds.length,
    templateReady: Boolean(looked), templateChosen: ob.templateChosen, cartBad: cartProblem(cart, ob.orderModes) !== null, basicsMet: contactMinimumMet(model), busy, menuPending,
  });
  const pageUrl = ob.draft.liveUrl ?? ob.pageUrl;
  const shownUrl = pageUrl ? pageUrl.replace(/^https?:\/\//, "") : "";
  const pending = pendingSteps(ob.skipped, stepper, ob.catalog ? ob.catalog.products.length : null);

  const uploads: Uploads = {
    ai: aiAvailable, reading: intake.reading, phase: intake.phase, menuPhase: intake.menuPhase, social: intake.social, menu: intake.menu, logo: intake.logo, cover: intake.cover,
    onSocial: intake.addSocial, onMenu: intake.addMenu, onRemoveSocial: intake.removeSocial, onRemoveMenu: intake.removeMenu,
    onLogo: (file) => void intake.addLogo(file), onCover: (file) => void intake.addCover(file), onClear: intake.clearSingle, onRetry: intake.retry,
  };

  /** What a step saves before the owner moves on; false keeps them on the step. */
  async function saveStep(): Promise<boolean> {
    if (step === "options") { const saved = await options.save(); if (saved) ob.refreshCatalog(); return saved; }
    if (step === "offers") return offers.save();
    if (step === "cart") ob.update((current) => writeCart(current, cart, ob.orderModes));
    return true;
  }
  async function onPrimary() {
    if (footer.kind === "welcome") { await ob.saveName(ob.personName); ob.next(); }
    else if (footer.kind === "template") setSheet("template");
    else if (footer.kind === "publish") setSheet("publish");
    else if (footer.kind === "finish") { await ob.finish(); exit(); }
    else if (await saveStep()) ob.next();
  }
  async function onSkip() {
    if (step === "publish") { await ob.finish(); exit(); } else ob.skip();
  }

  const templateName = siteTemplate(looked).nameEn;
  const templateModel = templateSheet(t, templateName, ob.busy, {
    confirm: () => void ob.confirmTemplate(looked).then((ok) => { if (ok) { setSheet(null); ob.next(); } }), cancel: () => setSheet(null),
  });
  // What the page would lack without its red values: then "publish without them" is not offered, only Review (on the step that holds the value).
  const blocked = missingWithoutReds(model, ob.fields);
  const publishModel = publishSheet(t, { reds: ob.reds.length, url: shownUrl, busy: ob.busy || timesNotice.checking, blocked }, {
    review: () => { setSheet(null); ob.go(blocked.length ? (blocked.includes("name") ? "page" : "quick") : ob.pageReds.length ? "page" : "quick"); },
    without: () => void timesNotice.guard(() => void ob.publish(true).then((done) => { if (done) setSheet(null); }), () => setSheet(null)),
    publish: () => void timesNotice.guard(() => void ob.publish(false).then((done) => { if (done) setSheet(null); }), () => setSheet(null)),
    cancel: () => setSheet(null),
  });
  const checkpoint = CHECKPOINTS[step];

  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto flex min-h-svh w-full max-w-xl flex-col bg-background" data-page="owner-onboarding" data-step={step}>
      <TopBar t={t} locale={locale} step={step} screen={ob.screen} stepper={stepper} reachable={ob.steps} showBack={step !== ob.steps[0] && step !== "done"} onBack={ob.back} onStep={ob.go}
        onToggleLocale={() => setLocale(locale === "ar" ? "en" : "ar")} brand={brand} />
      <main className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3 pt-3.5">
        {step === "welcome" && <WelcomeStep t={t} name={ob.personName} onName={ob.setPersonName} uploads={uploads} />}
        {step === "page" && <PageStep screen={ob.screen}
          name={{ t, model, values, fields: ob.fields, aiFilled: ob.aiFilled, personName: ob.personName, foundByAi: ob.aiFilled.size > 0, templateId: ob.activeTemplate, target, nonce: preview.nonce, ready: preview.ready, draw, waiting, onEdit: ob.editField, onConfirm: ob.confirmField }}
          hours={{ t, locale, model, values, hoursStatus: statusOf(ob.fields, "hours"), hoursHint: ob.hoursHint, onConfirm: ob.confirmField, onHours: ob.editHours, onModel: ob.update }}
          style={{ frames: { t, target, nonce: cards.nonce, ready: cards.ready, draw, waiting }, locale, suggested: ob.suggested, closest, current: looked, fixed: ob.chosenTemplate, onPick: ob.setPicked, onFull: (list) => setFull({ ...list, index: Math.max(0, list.ids.indexOf(looked)) }) }} />}
        {step === "quick" && <QuickStep t={t} values={values} fields={ob.fields} aiFilled={ob.aiFilled} extras={extras} wifi={ob.wifiEntitled ? readWifi(model) : null}
          onWifi={(form) => ob.update((current) => writeWifi(current, form))} onEdit={ob.editField} onConfirm={ob.confirmField}
          onExtras={(next) => { setExtras(next); ob.update((current) => writeExtras(current, next)); }} />}
        {step === "services" && <ServicesStep t={t} locale={locale} model={model} options={ob.suggestion?.serviceOptions ?? []} writing={services.writing} failed={services.failed}
          onTick={(option) => void services.tick(option)} onAdd={() => void services.addCustom()} onChange={services.change} onRemove={services.remove} />}
        {checkpoint && <Checkpoint t={t} kind={checkpoint} target={target} nonce={preview.nonce} ready={preview.ready} draw={draw} waiting={waiting} hasItems={(ob.catalog?.products.length ?? 0) > 0} />}
        {step === "menu" && <MenuStep t={t} ctx={ctx} aiAvailable={aiAvailable} waiting={intake.menuWaiting} language={language} onPending={setMenuPending} onSaved={() => { ob.setMenuReading(null); ob.refreshCatalog(); ob.next(); }}
          upload={ob.menuReading ? { reading: ob.menuReading, names: intake.menu.map((item) => item.name) } : null} />}
        {step === "media" && <MediaStep t={t} ctx={ctx} aiAvailable={aiAvailable} model={model} catalog={ob.catalog} onModel={(next) => ob.update(() => next)} onProductsChanged={ob.refreshCatalog} />}
        {step === "options" && <OptionsStep t={t} phase={options.phase} cards={options.cards} sections={options.sections} saving={options.saving} error={options.error} canAdd={options.sections.length > 0} suggestions={{ failed: options.suggestFailed, retrying: options.retrying, onRetry: () => void options.retrySuggestions() }}
          prep={{ rows: options.prep, onMinutes: options.setPrepMinutes, onConfirm: options.confirmPrep, onItem: options.setPrepItem }}
          onTick={(uid, ticked) => options.change(uid, { ticked })} onEdit={options.edit} onMove={options.moveTo} onRemove={options.remove} onAdd={options.addOwn} />}
        {step === "offers" && <OffersStep t={t} locale={locale} phase={offers.phase} running={offers.running} ideas={offers.ideas} kept={offers.kept} ticked={offers.ticked} saving={offers.saving} failed={offers.failed}
          onRunning={offers.toggleRunning} onIdea={offers.toggleIdea} />}
        {step === "cart" && <CartStep t={t} form={cart} modes={ob.orderModes} onChange={setCart} />}
        {step === "publish" && <PublishStep t={t} skipped={pending} basicsMissing={!contactMinimumMet(model)} issue={ob.draft.publishIssue?.message ?? ob.error} onGo={ob.go} />}
        {step === "done" && <DoneStep t={t} businessId={businessId} pageId={pageId} url={pageUrl} personName={ob.personName} title={displayName} />}
      </main>
      <WizardFooter model={footer} onPrimary={() => void onPrimary()} onSkip={() => void onSkip()} />
      <ConfirmSheet open={sheet === "template"} onClose={() => setSheet(null)} {...templateModel} error={ob.error} />
      <ConfirmSheet open={sheet === "publish"} onClose={() => setSheet(null)} {...publishModel} error={ob.draft.publishIssue?.message ?? ""} />
      {timesNotice.sheet}
      <OrderTimesSheet open={changingTimes} ctx={ctx} onDraftRevision={ob.draft.adoptDraftRevision} onClose={() => setChangingTimes(false)}
        onOpenHours={() => { setChangingTimes(false); ob.go("page"); }} />
      {full && step === "page" && (
        <StylePreview t={t} locale={locale} target={target} nonce={cards.nonce} draw={draw} waiting={waiting} ids={full.ids} index={full.index} listLabel={full.label}
          demo={browser.context ? { model, context: browser.context, language: locale, name: displayName, area: values.area, fallbackName: t.styles.demoName } : null}
          onIndex={(index) => setFull({ ...full, index })} onClose={() => setFull(null)}
          {...(ob.templateChosen ? {} : { onChoose: (id: string) => { ob.setPicked(id); setFull(null); setSheet("template"); } })} />
      )}
    </div>
  );
}

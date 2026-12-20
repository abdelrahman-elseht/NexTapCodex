// Owns the owner onboarding wizard: a full-screen flow outside the workspace shell (welcome, photos, page, contact, menu,
// media, publish, done), saved as the owner goes. Excludes each step's layout (steps/*.tsx) and the state (use-onboarding.ts).
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { imageUrl, type EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { pathFor } from "@/apps/owner/ui";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import { ConfirmSheet } from "./confirm-sheet";
import { copyFor } from "./copy";
import { contactMinimumMet, PAGE_FIELDS, CONTACT_FIELDS, readBookingWay, readField, statusOf } from "./fields";
import { footerModel, WizardFooter } from "./footer";
import { ContactStep } from "./steps/contact";
import { DoneStep } from "./steps/done";
import { MediaStep } from "./steps/media";
import { MenuStep } from "./steps/menu";
import { PageStep } from "./steps/page";
import { PhotosStep } from "./steps/photos";
import { PublishStep } from "./steps/publish";
import { WelcomeStep } from "./steps/welcome";
import { TopBar } from "./top-bar";
import { publishSheet, templateSheet } from "./sheets";
import { stepperSteps, useOnboarding } from "./use-onboarding";
import { usePhotoIntake } from "./use-photo-intake";
import type { Locale, Step, TextFieldKey } from "./types";
import "./onboarding.css";

type Sheet = "template" | "publish" | null;
const LANGUAGE_KEY = "nextap.owner.onboarding.language";

export default function OnboardingScreen({ locale, setLocale }: { locale: Locale; setLocale: (value: Locale) => void }) {
  const { businessId = "", pageId = "" } = useParams();
  const navigate = useNavigate();
  const t = copyFor(locale);
  const ob = useOnboarding({ businessId, pageId, locale });
  const [sheet, setSheet] = useState<Sheet>(null);
  const model = ob.model;
  // Arabic first: the wizard opens in Arabic once per browser session; the language button then works as usual.
  useEffect(() => {
    if (typeof sessionStorage === "undefined" || sessionStorage.getItem(LANGUAGE_KEY)) return;
    sessionStorage.setItem(LANGUAGE_KEY, "1");
    setLocale("ar");
  }, [setLocale]);

  const intake = usePhotoIntake({
    businessId, pageId, businessAlt: model?.businessName ?? "",
    onLogo: (logo) => ob.update((current) => ({ ...current, logo })),
    onCover: (cover) => ob.update((current) => ({ ...current, cover })),
    onResult: ob.applyIntake,
  });

  const ctx: EditorContext = useMemo(() => ({ businessId, pageId, locale }), [businessId, pageId, locale]);
  const exit = () => navigate(pathFor(businessId, pageId, "overview"));
  const values = useMemo(() => Object.fromEntries([...PAGE_FIELDS, ...CONTACT_FIELDS].map((key) => [key, model ? readField(model, key, statusOf(ob.fields, key)) : ""])) as Record<TextFieldKey, string>, [model, ob.fields]);

  if (ob.loading || !model) {
    if (ob.loadError) return <div dir={locale === "ar" ? "rtl" : "ltr"} className="grid gap-3 p-4" role="alert"><p className="text-sm text-destructive">{ob.loadError.message}</p><Button type="button" variant="outline" size="touch" onClick={ob.retry}>{t.failed}</Button></div>;
    return <div className="p-4"><LoadingState /></div>;
  }

  const { step } = ob;
  const aiAvailable = ob.progress?.aiAvailable ?? false;
  const stepper = stepperSteps(ob.steps);
  const displayName = (locale === "ar" ? values.nameAr || values.nameEn : values.nameEn || values.nameAr) || model.businessName;
  const brand = ob.templateChosen && ob.chosenTemplate && step !== "welcome"
    ? { templateId: ob.chosenTemplate, name: displayName, logoUrl: imageUrl(ctx, model.logo.mediaAssetId ? model.logo : null) } : null;
  const first = ob.steps[0];
  const footer = footerModel({
    t, step, steps: ob.steps, name: ob.personName, phase: intake.phase, hasPhotos: Boolean(intake.social.length || intake.logo || intake.cover),
    pageReds: ob.pageReds.length, contactReds: ob.contactReds.length, templateReady: Boolean(ob.templateChosen || ob.picked), templateChosen: ob.templateChosen,
    basicsMet: contactMinimumMet(model), busy: ob.busy,
  });
  const pageUrl = ob.draft.liveUrl ?? ob.pageUrl;
  const shownUrl = pageUrl ? pageUrl.replace(/^https?:\/\//, "") : "";
  const pending = ob.skipped.filter((item): item is Step => stepper.includes(item as never) && item !== "publish") as Step[];

  async function onPrimary() {
    if (footer.kind === "welcome") { await ob.saveName(ob.personName); ob.next(); }
    else if (footer.kind === "fill") { if (intake.social.length) await intake.read(); else ob.next(); }
    else if (footer.kind === "template") setSheet("template");
    else if (footer.kind === "publish") setSheet("publish");
    else if (footer.kind === "finish") { await ob.finish(); exit(); }
    else ob.next();
  }
  async function onSkip() {
    if (step === "publish") { await ob.finish(); exit(); } else ob.skip();
  }

  const reds = ob.reds.length;
  const templateName = ob.picked ? siteTemplate(ob.picked).nameEn : "";
  const templateModel = templateSheet(t, templateName, ob.busy, {
    confirm: () => void ob.confirmTemplate().then((ok) => { if (ok) { setSheet(null); ob.next(); } }), cancel: () => setSheet(null),
  });
  const publishModel = publishSheet(t, { reds, url: shownUrl, busy: ob.busy }, {
    review: () => { setSheet(null); ob.go(ob.pageReds.length ? "page" : "contact"); },
    without: () => void ob.publish(true).then((done) => { if (done) setSheet(null); }),
    publish: () => void ob.publish(false).then((done) => { if (done) setSheet(null); }),
    cancel: () => setSheet(null),
  });

  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto flex min-h-svh w-full max-w-xl flex-col bg-background" data-page="owner-onboarding" data-step={step}>
      <TopBar t={t} locale={locale} step={step} stepper={stepper} reachable={ob.steps} showBack={step !== first && step !== "done"} onBack={ob.back} onStep={ob.go}
        onToggleLocale={() => setLocale(locale === "ar" ? "en" : "ar")} brand={brand} />
      <main className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3 pt-3.5">
        {step === "welcome" && <WelcomeStep t={t} name={ob.personName} onName={ob.setPersonName} />}
        {step === "photos" && <PhotosStep t={t} phase={intake.phase} social={intake.social} logo={intake.logo} cover={intake.cover} onSocial={intake.addSocial} onRemoveSocial={intake.removeSocial}
          onLogo={(file) => void intake.addLogo(file)} onCover={(file) => void intake.addCover(file)} onClear={intake.clearSingle} onManual={ob.next} />}
        {step === "page" && <PageStep t={t} locale={locale} values={values} fields={ob.fields} aiFilled={ob.aiFilled} personName={ob.personName} foundByAi={ob.aiFilled.size > 0} templateId={ob.activeTemplate}
          logoUrl={imageUrl(ctx, model.logo.mediaAssetId ? model.logo : null)} coverUrl={imageUrl(ctx, model.cover.mediaAssetId ? model.cover : null)}
          suggested={ob.suggested} picked={ob.picked} fixed={ob.chosenTemplate} onEdit={ob.editField} onConfirm={ob.confirmField} onPick={ob.setPicked} />}
        {step === "contact" && <ContactStep t={t} values={values} fields={ob.fields} aiFilled={ob.aiFilled} templateId={ob.activeTemplate} way={readBookingWay(model)} onWay={ob.setBooking} onEdit={ob.editField} onConfirm={ob.confirmField} />}
        {step === "menu" && <MenuStep t={t} ctx={ctx} aiAvailable={aiAvailable} onSaved={() => { ob.refreshCatalog(); ob.next(); }} />}
        {step === "media" && <MediaStep t={t} ctx={ctx} aiAvailable={aiAvailable} model={model} products={ob.catalog?.products ?? null} onModel={(next) => ob.update(() => next)} onProductsChanged={ob.refreshCatalog} />}
        {step === "publish" && <PublishStep t={t} skipped={pending} basicsMissing={!contactMinimumMet(model)} issue={ob.draft.publishIssue?.message ?? ob.error} onGo={ob.go} />}
        {step === "done" && <DoneStep t={t} businessId={businessId} pageId={pageId} url={pageUrl} personName={ob.personName} title={displayName} />}
      </main>
      <WizardFooter model={footer} t={t} onPrimary={() => void onPrimary()} onSkip={() => void onSkip()} />
      <ConfirmSheet open={sheet === "template"} onClose={() => setSheet(null)} {...templateModel} error={ob.error} />
      <ConfirmSheet open={sheet === "publish"} onClose={() => setSheet(null)} {...publishModel} error={ob.draft.publishIssue?.message ?? ""} />
    </div>
  );
}

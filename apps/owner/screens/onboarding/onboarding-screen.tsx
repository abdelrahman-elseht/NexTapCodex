// Owns the owner onboarding wizard's route: a full-screen flow outside the workspace shell. It loads the saved progress and the page
// draft, opens in Arabic (or the language the owner chose last, language.ts), and hands the loaded state to the wizard (wizard.tsx). Excludes every step.
import { useCallback, useLayoutEffect } from "react";
import { useParams } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { primeOwnerFences } from "@/apps/owner/api";
import { copyFor } from "./copy";
import { rememberWizardLanguage, wizardLanguage } from "./language";
import { useOnboarding } from "./use-onboarding";
import { Wizard } from "./wizard";
import type { Locale } from "./types";
import "./onboarding.css";

export default function OnboardingScreen({ locale, setLocale }: { locale: Locale; setLocale: (value: Locale) => void }) {
  const { businessId = "", pageId = "" } = useParams();
  const t = copyFor(locale);
  // The wizard sits outside the workspace shell, which is what normally reads the business's fences (discovery). A layout effect runs before the
  // loading effects below, so the progress and draft requests wait for discovery instead of going out stale (403 stale_revision, then a retry).
  useLayoutEffect(() => { primeOwnerFences(businessId); }, [businessId]);
  const ob = useOnboarding({ businessId, pageId, locale });
  // Arabic first: the wizard opens in Arabic, or in the language the owner chose last (kept in the browser, so a reload keeps it).
  const store = typeof localStorage === "undefined" ? null : localStorage;
  useLayoutEffect(() => { setLocale(wizardLanguage(store)); }, [setLocale, store]);
  const chooseLocale = useCallback((value: Locale) => { rememberWizardLanguage(store, value); setLocale(value); }, [setLocale, store]);

  // Only the first load replaces the wizard with the loading state: a later reload of the draft must not drop what the owner has added.
  if (!ob.model || !ob.progress) {
    if (ob.loadError) return <div dir={locale === "ar" ? "rtl" : "ltr"} className="grid gap-3 p-4" role="alert"><p className="text-sm text-destructive">{ob.loadError.message}</p><Button type="button" variant="outline" size="touch" onClick={ob.retry}>{t.failed}</Button></div>;
    return <div className="p-4"><LoadingState /></div>;
  }
  return <Wizard ob={ob} model={ob.model} businessId={businessId} pageId={pageId} locale={locale} setLocale={chooseLocale} />;
}

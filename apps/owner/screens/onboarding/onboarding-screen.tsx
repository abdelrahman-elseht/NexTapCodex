// Owns the owner onboarding wizard's route: a full-screen flow outside the workspace shell. It loads the saved progress and the page
// draft, opens in Arabic once per browser session, and hands the loaded state to the wizard (wizard.tsx). Excludes every step.
import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { copyFor } from "./copy";
import { useOnboarding } from "./use-onboarding";
import { Wizard } from "./wizard";
import type { Locale } from "./types";
import "./onboarding.css";

const LANGUAGE_KEY = "nextap.owner.onboarding.language";

export default function OnboardingScreen({ locale, setLocale }: { locale: Locale; setLocale: (value: Locale) => void }) {
  const { businessId = "", pageId = "" } = useParams();
  const t = copyFor(locale);
  const ob = useOnboarding({ businessId, pageId, locale });
  // Arabic first: the wizard opens in Arabic once per browser session; the language button then works as usual.
  useEffect(() => {
    if (typeof sessionStorage === "undefined" || sessionStorage.getItem(LANGUAGE_KEY)) return;
    sessionStorage.setItem(LANGUAGE_KEY, "1");
    setLocale("ar");
  }, [setLocale]);

  if (ob.loading || !ob.model) {
    if (ob.loadError) return <div dir={locale === "ar" ? "rtl" : "ltr"} className="grid gap-3 p-4" role="alert"><p className="text-sm text-destructive">{ob.loadError.message}</p><Button type="button" variant="outline" size="touch" onClick={ob.retry}>{t.failed}</Button></div>;
    return <div className="p-4"><LoadingState /></div>;
  }
  return <Wizard ob={ob} model={ob.model} businessId={businessId} pageId={pageId} locale={locale} setLocale={setLocale} />;
}

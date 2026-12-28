// Owns the new café setup's route (`…/setup`): a full-screen flow outside the workspace
// shell. It loads the state, opens in Arabic or the language chosen last, and hands both to the frame. Excludes every screen.
import { useCallback, useLayoutEffect } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { primeOwnerFences } from "@/apps/owner/api";
import { pathFor } from "@/apps/owner/ui";
import { rememberWizardLanguage, wizardLanguage } from "../onboarding/language";
import type { Locale } from "../onboarding/types";
import { SetupFrame } from "./frame";
import { useSetupState, type SetupState } from "./use-setup";

export default function SetupRoute({ locale, setLocale }: { locale: Locale; setLocale: (value: Locale) => void }) {
  const { businessId = "", pageId = "" } = useParams();
  const navigate = useNavigate();
  // Outside the workspace shell, which normally reads the business's fences first.
  useLayoutEffect(() => { primeOwnerFences(businessId); }, [businessId]);
  const state = useSetupState({ businessId, pageId, locale });
  const store = typeof localStorage === "undefined" ? null : localStorage;
  useLayoutEffect(() => { setLocale(wizardLanguage(store)); }, [setLocale, store]);
  const chooseLocale = useCallback((value: Locale) => { rememberWizardLanguage(store, value); setLocale(value); }, [setLocale, store]);
  const { save } = state;
  // Home reads the saved position, so it is saved before going there. A refused save stays, to show where the setup is now.
  const leave = useCallback(() => {
    const home = () => navigate(pathFor(businessId, pageId, "overview"));
    void save().then((taken) => { if (taken) home(); }, home);
  }, [save, navigate, businessId, pageId]);

  // A finished café is changed from the app, not by going through setup again: its address leads Home. The live screen and
  // its lessons follow the publish that finishes it, in the same visit, so they are not touched by this.
  if (state.finishedBefore) return <Navigate to={pathFor(businessId, pageId, "overview")} replace />;

  if (state.loading || !state.plan || !state.model) {
    if (state.loadError) return <div dir={locale === "ar" ? "rtl" : "ltr"} className="grid gap-3 p-4" role="alert"><p className="text-sm text-destructive">{state.loadError.message}</p><Button type="button" variant="outline" size="touch" onClick={state.retry}>{locale === "ar" ? "أعد المحاولة" : "Try again"}</Button></div>;
    return <div className="p-4"><LoadingState /></div>;
  }
  return <SetupFrame setup={state as SetupState} onLocale={chooseLocale} onLeave={leave} />;
}

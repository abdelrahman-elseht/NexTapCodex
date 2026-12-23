// Owns the wizard's bottom bar: the one primary button for the step, the red hint above it, and the quiet "skip for now".
// The publish button exists only on the publish step, whose quiet action is "later"; a preview has no skip. Excludes what each press does (onboarding-screen.tsx).
import { Button } from "@/apps/shared/components/ui/button";
import type { OnboardingCopy } from "./copy";
import { nextScreen } from "./page-screens";
import { isCheckpoint, type PageScreen, type Step } from "./types";

export type FooterKind = "welcome" | "template" | "next" | "publish" | "finish";
/** `skipLabel` is "skip for now" on every step but the last, where the quiet action is "later" and leaves the page unpublished. */
export type FooterModel = { kind: FooterKind; label: string; disabled: boolean; hint: string; showSkip: boolean; skipLabel: string; /** A quiet line above the button that is not a problem (the style choice is one-time). */ note?: string };

export type FooterInput = {
  t: OnboardingCopy; step: Step; /** The open screen of the page step (the first when left out). */ screen?: PageScreen; steps: readonly Step[]; name: string; /** Photos are still being read or uploaded. */ reading: boolean;
  /** Red fields on the open screen of the page step. */ pageReds: number; quickReds: number; templateReady: boolean; templateChosen: boolean; cartBad: boolean; basicsMet: boolean; busy: boolean;
  /** Rows the menu step read that are not imported yet (0 when none, or off the menu step). */ menuPending?: number;
};

export function footerModel(input: FooterInput): FooterModel {
  const { t, step, steps, busy } = input;
  const nextStep = steps[steps.indexOf(step) + 1];
  const continueLabel = nextStep && nextStep in t.steps ? t.continueTo(t.steps[nextStep as keyof typeof t.steps]) : t.continueTo("");
  // A preview has nothing to fill, so it has nothing to skip; done is the end.
  const skippable = !isCheckpoint(step) && step !== "done";
  const base = { showSkip: skippable, skipLabel: t.skip };
  switch (step) {
    case "welcome": return { ...base, kind: "welcome", label: t.continueTo(t.steps.page), disabled: !input.name.trim() || input.reading || busy, hint: input.reading ? t.welcome.reading : "" };
    case "page": {
      const screen = input.screen ?? "name";
      const red = input.pageReds > 0 ? t.page.reviewRed : "";
      const following = nextScreen(screen);
      if (following) return { ...base, kind: "next", label: t.continueTo(t.screens[following]), disabled: Boolean(red) || busy, hint: red };
      if (input.templateChosen) return { ...base, kind: "next", label: continueLabel, disabled: busy, hint: "" };
      const hint = input.templateReady ? "" : t.page.needStyle;
      return { ...base, kind: "template", label: t.styles.use, disabled: Boolean(hint) || busy, hint, note: t.styles.once };
    }
    case "quick": return { ...base, kind: "next", label: continueLabel, disabled: input.quickReds > 0, hint: input.quickReds > 0 ? t.quick.reviewRed : "" };
    case "cart": return { ...base, kind: "next", label: continueLabel, disabled: input.cartBad || busy, hint: input.cartBad ? t.cart.bad : "" };
    case "options":
    case "offers": return { ...base, kind: "next", label: continueLabel, disabled: busy, hint: "" };
    // Moving on with rows read and not imported is allowed, but the hint says they will be left out.
    case "menu": return { ...base, kind: "next", label: continueLabel, disabled: false, hint: (input.menuPending ?? 0) > 0 ? t.menu.notImported(input.menuPending!) : "" };
    case "services":
    case "home_check":
    case "media":
    case "catalog_check":
    case "final_check": return { ...base, kind: "next", label: continueLabel, disabled: false, hint: "" };
    case "publish": return { ...base, skipLabel: t.later, kind: "publish", label: busy ? t.publish.publishing : t.publish.action, disabled: !input.basicsMet || busy, hint: "" };
    case "done": return { ...base, kind: "finish", label: t.done.finish, disabled: false, hint: "" };
  }
}

export function WizardFooter({ model, onPrimary, onSkip }: { model: FooterModel; onPrimary: () => void; onSkip: () => void }) {
  return (
    <footer data-footer-bar className="sticky bottom-0 grid gap-1.5 border-t bg-background px-4 pb-4 pt-2.5">
      {model.note && <p className="text-center text-xs text-muted-foreground">{model.note}</p>}
      {model.hint && <p role="status" className="text-center text-xs text-red-800">{model.hint}</p>}
      <Button type="button" size="touch" data-footer={model.kind} className="h-[52px] rounded-xl text-base font-semibold" disabled={model.disabled} onClick={onPrimary}>{model.label}</Button>
      {model.showSkip && <button type="button" onClick={onSkip} className="min-h-12 text-sm text-muted-foreground underline-offset-4 hover:underline">{model.skipLabel}</button>}
    </footer>
  );
}

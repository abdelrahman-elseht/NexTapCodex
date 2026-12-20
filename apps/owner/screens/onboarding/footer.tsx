// Owns the wizard's bottom bar: the one primary button for the step, the red hint above it, and the quiet "skip for now".
// The publish button exists only on the publish step. Excludes what each press does (onboarding-screen.tsx).
import { Button } from "@/apps/shared/components/ui/button";
import type { OnboardingCopy } from "./copy";
import type { IntakePhase } from "./use-photo-intake";
import type { Step } from "./types";

export type FooterKind = "welcome" | "fill" | "see" | "template" | "next" | "publish" | "finish";
export type FooterModel = { kind: FooterKind; label: string; disabled: boolean; hint: string; showSkip: boolean };

export type FooterInput = {
  t: OnboardingCopy; step: Step; steps: readonly Step[]; name: string; phase: IntakePhase; hasPhotos: boolean;
  pageReds: number; contactReds: number; templateReady: boolean; templateChosen: boolean; basicsMet: boolean; busy: boolean;
};

export function footerModel(input: FooterInput): FooterModel {
  const { t, step, steps, busy } = input;
  const nextStep = steps[steps.indexOf(step) + 1];
  const continueLabel = nextStep && nextStep in t.steps ? t.continueTo(t.steps[nextStep as keyof typeof t.steps]) : t.continueTo("");
  switch (step) {
    case "welcome": return { kind: "welcome", label: t.welcome.start, disabled: !input.name.trim() || busy, hint: "", showSkip: true };
    case "photos":
      if (input.phase === "done") return { kind: "see", label: t.photos.seeFound, disabled: false, hint: "", showSkip: true };
      if (input.phase === "failed") return { kind: "see", label: t.photos.carryOn, disabled: false, hint: "", showSkip: true };
      return { kind: "fill", label: t.photos.fill, disabled: !input.hasPhotos || input.phase === "reading", hint: "", showSkip: true };
    case "page": {
      const hint = input.pageReds > 0 ? t.page.reviewRed : !input.templateReady ? t.page.needStyle : "";
      return { kind: input.templateChosen ? "next" : "template", label: continueLabel, disabled: Boolean(hint) || busy, hint, showSkip: true };
    }
    case "contact": return { kind: "next", label: continueLabel, disabled: input.contactReds > 0, hint: input.contactReds > 0 ? t.contact.reviewRed : "", showSkip: true };
    case "menu":
    case "media": return { kind: "next", label: continueLabel, disabled: false, hint: "", showSkip: true };
    case "publish": return { kind: "publish", label: busy ? t.publish.publishing : t.publish.action, disabled: !input.basicsMet || busy, hint: "", showSkip: true };
    case "done": return { kind: "finish", label: t.done.finish, disabled: false, hint: "", showSkip: false };
  }
}

export function WizardFooter({ model, t, onPrimary, onSkip }: { model: FooterModel; t: OnboardingCopy; onPrimary: () => void; onSkip: () => void }) {
  return (
    <footer className="sticky bottom-0 grid gap-1.5 border-t bg-background px-4 pb-4 pt-2.5">
      {model.hint && <p role="status" className="text-center text-xs text-red-800">{model.hint}</p>}
      <Button type="button" size="touch" data-footer={model.kind} className="h-[52px] rounded-xl text-base font-semibold" disabled={model.disabled} onClick={onPrimary}>{model.label}</Button>
      {model.showSkip && <button type="button" onClick={onSkip} className="min-h-11 text-sm text-muted-foreground underline-offset-4 hover:underline">{t.skip}</button>}
    </footer>
  );
}

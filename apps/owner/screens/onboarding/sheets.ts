// Owns what the wizard's two confirm sheets say and offer: the template lock-in and the publish confirmation (with the
// choice to review or publish without the fields still marked unsure). Pure; the screen supplies what each button does.
import type { ConfirmAction } from "./confirm-sheet";
import type { OnboardingCopy } from "./copy";

type Sheet = { title: string; body: string; actions: ConfirmAction[] };

export function templateSheet(t: OnboardingCopy, templateName: string, busy: boolean, on: { confirm: () => void; cancel: () => void }): Sheet {
  return {
    title: t.page.sheetTitle(templateName), body: t.page.sheetBody,
    actions: [{ label: t.confirm, disabled: busy, onPress: on.confirm }, { label: t.cancel, variant: "outline", onPress: on.cancel }],
  };
}

/** With red fields left the sheet says how many and offers Review them (the first one) or Publish without them; never a plain publish. */
export function publishSheet(t: OnboardingCopy, input: { reds: number; url: string; busy: boolean }, on: { review: () => void; without: () => void; publish: () => void; cancel: () => void }): Sheet {
  if (input.reds > 0) {
    return {
      title: t.publish.sheetTitle, body: t.publish.redBody(input.reds),
      actions: [
        { label: t.publish.review, onPress: on.review },
        { label: t.publish.without, variant: "outline", disabled: input.busy, onPress: on.without },
        { label: t.cancel, variant: "ghost", onPress: on.cancel },
      ],
    };
  }
  return {
    title: t.publish.sheetTitle, body: t.publish.sheetBody(input.url),
    actions: [{ label: t.publish.sheetYes, disabled: input.busy, onPress: on.publish }, { label: t.cancel, variant: "outline", onPress: on.cancel }],
  };
}

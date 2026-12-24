// Owns what the wizard's two confirm sheets say and offer: the template lock-in and the publish confirmation (with the
// choice to review or publish without the fields still marked unsure). Pure; the screen supplies what each button does.
import type { ConfirmAction } from "./confirm-sheet";
import type { OnboardingCopy } from "./copy";

type Sheet = { title: string; body: string; actions: ConfirmAction[]; slowText?: string };

export function templateSheet(t: OnboardingCopy, templateName: string, busy: boolean, on: { confirm: () => void; cancel: () => void }): Sheet {
  return {
    title: t.page.sheetTitle(templateName), body: t.page.sheetBody,
    actions: [{ label: t.confirm, disabled: busy, onPress: on.confirm }, { label: t.cancel, variant: "outline", onPress: on.cancel }],
  };
}

/** While it publishes, the pressed button says so and the other choices are off: publishing cannot be cancelled. With red fields left the sheet says how many and offers Review them (the first one) or Publish without them; never a plain publish.
 *  `blocked` is what the page would lack once the reds are cleared (fields.ts missingWithoutReds, the Worker's own minimum): then publishing
 *  without them would be refused, so the sheet offers only Review, with one line on what must be confirmed. */
export function publishSheet(t: OnboardingCopy, input: { reds: number; url: string; busy: boolean; blocked?: Array<"name" | "contact"> }, on: { review: () => void; without: () => void; publish: () => void; cancel: () => void }): Sheet {
  if (input.reds > 0 && input.blocked?.length) {
    return {
      title: t.publish.sheetTitle, body: t.publish.mustConfirm(input.blocked),
      actions: [{ label: t.publish.review, onPress: on.review }, { label: t.cancel, variant: "ghost", onPress: on.cancel }],
    };
  }
  const running = (label: string) => ({ label: input.busy ? t.publish.publishing : label, disabled: input.busy, busy: input.busy });
  if (input.reds > 0) {
    return {
      title: t.publish.sheetTitle, body: t.publish.redBody(input.reds), slowText: t.publish.stillPublishing,
      actions: [
        { label: t.publish.review, disabled: input.busy, onPress: on.review },
        { ...running(t.publish.without), variant: "outline", onPress: on.without },
        { label: t.cancel, variant: "ghost", disabled: input.busy, onPress: on.cancel },
      ],
    };
  }
  return {
    title: t.publish.sheetTitle, body: t.publish.sheetBody(input.url), slowText: t.publish.stillPublishing,
    actions: [{ ...running(t.publish.sheetYes), onPress: on.publish }, { label: t.cancel, variant: "outline", disabled: input.busy, onPress: on.cancel }],
  };
}

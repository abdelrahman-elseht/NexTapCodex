// Owns a part's checkpoint: the real page, then "Publish now" or "Keep going". Publishing is the page editor's own (with
// the notice before ordering times start); a name, a number or a detail still marked unsure stops it, with the way to the
// screen that fixes it. Excludes each part's own rows (screens/*-ready.tsx) and the screen after publishing (published.tsx).
import { useContext, useState, type ReactNode } from "react";
import { ChevronRight, Info, ListChecks } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { Button } from "@/apps/shared/components/ui/button";
import { useOrderTimesNotice } from "../live-editor/order-times-notice";
import { allRedKeys, clearRedFields, missingWithoutReds } from "../onboarding/fields";
import { OrderTimesSheet } from "../onboarding/order-times-sheet";
import { emptyStatuses, type TextFieldKey } from "../onboarding/types";
import { setupCopy } from "./copy";
import { headerCount, partOf, partsFor, type SetupScreen } from "./flow";
import { PagePreview } from "./page-preview";
import { Published } from "./published";
import { numberToCheck } from "./screens/reach-contacts";
import { heldKey, readHeld } from "./screens/reach-held";
import { SetupRow } from "./screens/setup-row";
import { StepsContext, useSetup, useStepFrame } from "./step";

/** The screen that holds each detail that can be marked unsure. */
const HOLDS: Record<TextFieldKey, SetupScreen> = { nameAr: "cafe", nameEn: "cafe", area: "cafe", hours: "hours", phone: "reach", whatsapp: "reach", address: "reach" };

type Props = {
  /** The part's own rows. */ children?: ReactNode; /** Shown instead of the page. */ preview?: ReactNode;
  /** Said under the title about what guests will miss; it stops nothing. */ warning?: string;
};

export function Checkpoint(props: Props) {
  // Each side sets the bottom bar itself (useStepFrame), so only one of them is mounted.
  const [published, setPublished] = useState(false);
  const setup = useSetup();
  if (!published) return <Ready {...props} onPublished={() => setPublished(true)} />;
  const parts = partsFor(setup.plan);
  const part = partOf(setup.position.at);
  return <Published part={part} following={parts[parts.indexOf(part) + 1]} />;
}

function Ready({ children, preview, warning, onPublished }: Props & { onPublished: () => void }) {
  const setup = useSetup();
  const { locale, position, plan, model, fields, draft, businessId, pageId } = setup;
  const t = setupCopy(locale);
  const { openSteps, leave } = useContext(StepsContext);
  const part = partOf(position.at);
  const parts = partsFor(plan);
  const following = parts[parts.indexOf(part) + 1];
  const [looking, setLooking] = useState(false);
  const [changingTimes, setChangingTimes] = useState(false);
  const notice = useOrderTimesNotice({ businessId, pageId, locale, flush: draft.flush, onChangeTimes: () => setChangingTimes(true) });

  // nothing marked unsure here: this is only what the page does not hold at all
  const missing = missingWithoutReds(model, emptyStatuses());
  const reds = allRedKeys(fields);
  // a number that cannot be one, typed and not taken or already on the page, stops publishing too
  const badNumber = numberToCheck(model, readHeld(typeof localStorage === "undefined" ? null : localStorage, heldKey(businessId, pageId)).typed, locale);
  const fixes = [...new Set<SetupScreen>([...missing.map((what) => (what === "name" ? "cafe" as const : "reach" as const)), ...reds.map((key) => HOLDS[key]), ...(badNumber ? ["reach" as const] : [])])];
  const fixName = (screen: SetupScreen) => (screen === "cafe" ? t.openName : screen === "hours" ? t.openHours : t.openNumbers);
  // asks only for what is missing: a phone already there is never asked for
  const lacking = missing.length > 1 ? t.missingBasics : missing[0] === "name" ? t.missingName : missing[0] ? t.missingNumber : "";
  const hint = badNumber ?? (lacking ? lacking : reds.length ? t.checkFirst : draft.publishIssue?.message ?? "");

  // A detail never confirmed is never published: the owner may leave such details out, when the page can do without them.
  const mayLeaveOut = reds.length > 0 && !badNumber && missingWithoutReds(model, fields).length === 0;
  async function leaveOut() {
    const cleared = clearRedFields(model, fields);
    setup.setFields(cleared.fields);
    await draft.commit(cleared.model);
    await publish();
  }

  async function publish() {
    if (!(await draft.publish())) return;
    setup.pass(part);
    if (!following) setup.finish();
    onPublished();
  }

  useStepFrame({
    primary: t.publish,
    disabled: fixes.length > 0,
    busy: draft.publishing || notice.checking,
    hint,
    secondary: following === "menu" || following === "orders" ? { label: t.keepGoing[following], onPress: () => setup.next(position.at) } : undefined,
    // the last part offers a look at the whole page first; a plan with only the page part offers to stop here
    skip: following ? null : part === "page" ? t.leave : t.seeFirst,
    onSkip: part === "page" ? leave : () => setLooking(true),
    onPrimary: () => { void notice.guard(() => void publish()); return false; },
  });

  return (
    <div className="grid gap-3" data-checkpoint={part}>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t.ready[part]}</h1>
        <p className="text-sm text-muted-foreground">{t.readyNote[part]}</p>
      </div>
      {warning && <p role="status" data-warning className="flex items-start gap-2 rounded-2xl bg-muted px-3 py-3 text-sm"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{warning}</p>}
      {fixes.length > 0 && (
        <ul className="grid gap-1.5">
          {fixes.map((screen) => (
            <li key={screen}><Button type="button" variant="outline" size="touch" data-help="tour.setup.ready.fix" data-fix={screen} className="w-full justify-between" onClick={() => setup.go(screen)}>{fixName(screen)}<ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Button></li>
          ))}
          {mayLeaveOut && (
            <li><Button type="button" variant="ghost" size="touch" data-without className="w-full underline underline-offset-4" disabled={draft.publishing || notice.checking} onClick={() => { void notice.guard(() => void leaveOut()); }}>{t.without}</Button></li>
          )}
        </ul>
      )}
      <div data-help="tour.setup.ready.page" className="grid grid-cols-[minmax(0,1fr)]">{preview ?? <PagePreview />}</div>
      <ul className="grid">
        {children}
        <li className="border-b" data-again>
          <SetupRow help="tour.setup.ready.again" icon={ListChecks} title={t.again} sub={t.allSteps(headerCount(position.at, plan).total)} onPress={openSteps} />
        </li>
      </ul>
      {notice.sheet}
      <OrderTimesSheet open={changingTimes} ctx={setup.ctx} onDraftRevision={draft.adoptDraftRevision} onClose={() => setChangingTimes(false)}
        onOpenHours={() => { setChangingTimes(false); setup.go("hours"); }} />
      <Sheet open={looking} onOpenChange={setLooking}>
        <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto data-[side=bottom]:h-[92svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
            <SheetTitle>{t.preview}</SheetTitle>
            <Button type="button" variant="ghost" size="touch" onClick={() => setLooking(false)}>{t.close}</Button>
          </div>
          {looking && <PagePreview className="min-h-0 flex-1" />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

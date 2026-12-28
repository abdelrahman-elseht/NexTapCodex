// Owns the Loyalty screen's Stamp card tab (docs/specs/ui-refactor/LOYALTY_SCREEN.md, L-5 and L-6): the first visit (one
// sentence, the empty card, "Turn stamps on"), then the switch with how many customers have a card (or keep their stamps), the card as customers see it with "Change", and one line per rule that shows its value and opens
// its own page (rule-pages.tsx). Every change saves by itself (use-program-save.ts).
import { useState } from "react";
import { ChevronRight, Pencil, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { arCount } from "@/apps/shared/plural";
import type { ContextProps } from "../../types";
import type { Program } from "../counter/counter-api";
import { Switch } from "../live-editor/editors/controls";
import { isRule, Line, StampRow, type LoyaltyView, type Saved } from "./bits";
import { UNPICKED, useMenu } from "./free-item";
import type { GiftPick } from "./gift-model";
import { RulePage } from "./rule-pages";
import { gapWords, inSentence, limitWords, lineWords, minimumWords, stampsWords } from "./rules";
import { useProgramSave } from "./use-program-save";

type Props = ContextProps & {
  program: Program; cards: number | null; view: LoyaltyView | null; openView: (view: LoyaltyView) => void; back: () => void;
  tell: (saved: Saved | null) => void; onSaved: (program: Program) => void;
  /** Someone can sign in to stamp; without one the tab offers the way to Staff. */
  staffed: boolean; onStaff: () => void;
};

/** "8 stamps = a free coffee". */
export const offerWords = (needed: number, program: Program, ar: boolean) => `${stampsWords(needed, ar)} = ${ar ? program.rewardAr : inSentence(program.rewardEn)}`;

export function StampCard({ businessId, pageId, locale, program, cards, view, openView, back, tell, onSaved, staffed, onStaff }: Props) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const { save, state } = useProgramSave({ businessId, pageId, locale, tell, onSaved });
  // For the lessons: stamps were already off when this tab opened, so "turn them off" has nothing to do.
  const [wasOff] = useState(!program.enabled);
  // The menu is read once, when "What is free?" or its picker first opens.
  const picking = view === "free" || view === "pick" || view === "start";
  const [asked, setAsked] = useState(picking);
  if (picking && !asked) setAsked(true);
  const { menu, retry } = useMenu(businessId, pageId, locale, asked);
  // For the lessons: the pick saved after its page has closed.
  const report = <span hidden data-help-report="loyalty.pick" data-help-state={state} />;
  const pick = (words: GiftPick) => { back(); void save(view === "start" ? { ...words, enabled: true } : words); };
  if (isRule(view)) {
    return <>{report}<RulePage businessId={businessId} pageId={pageId} locale={locale} view={view} program={program} state={state} save={(patch) => void save(patch)} back={back}
      menu={menu} retry={retry} openView={openView} pick={pick} /></>;
  }

  // For the lessons: whether stamps are on, so they skip what is already done.
  const tickMark = program.enabled ? { help: "loyalty.is-on" as const } : { help: "loyalty.is-off" as const };
  const reward = ar ? program.rewardAr : inSentence(program.rewardEn);
  // Sample stamps on the card once someone has one; empty before.
  const card = (
    <div className="grid gap-3 rounded-2xl bg-muted p-4">
      <StampRow filled={cards === 0 ? 0 : Math.min(5, program.stampsNeeded - 1)} needed={program.stampsNeeded} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{offerWords(program.stampsNeeded, program, ar)}</p>
        <Button type="button" variant="outline" size="touch" data-help="loyalty.change" onClick={() => openView("free")}><Pencil aria-hidden="true" />{tr("Change", "تغيير")}</Button>
      </div>
    </div>
  );

  if (!program.enabled && cards === 0) {
    return (
      <div className="grid gap-4" data-help="loyalty.program" data-testid="loyalty-first">
        {report}
        {wasOff && <span className="sr-only" data-help="loyalty.was-off" />}
        <div className="grid gap-2 pt-2 text-center">
          <h2 className="text-lg font-semibold">{tr("Bring your customers back", "اجعل عملاءك يعودون")}</h2>
          <p className="text-sm text-muted-foreground">{tr(`They collect stamps with their phone number. After ${program.stampsNeeded}, they get ${reward}.`,
            `يجمعون الأختام برقم هاتفهم. بعد ${stampsWords(program.stampsNeeded, true)} يحصلون على ${reward}.`)}</p>
        </div>
        {card}
        <div data-help="loyalty.on" className="grid gap-2">
          <span data-help={tickMark.help}>
            <Button type="button" size="touch-lg" className="w-full text-base" disabled={state === "saving"}
              onClick={() => { if (program.rewardEn === UNPICKED) openView("start"); else void save({ enabled: true }); }}>{tr("Turn stamps on", "تشغيل الأختام")}</Button>
          </span>
          <p className="text-center text-sm text-muted-foreground">{tr("No app. No SMS.", "بدون تطبيق وبدون رسائل.")}</p>
        </div>
      </div>
    );
  }

  const have = cards === null ? null : cards === 0 ? tr("No customer has a card yet.", "لا يوجد عميل لديه بطاقة بعد.")
    : program.enabled
      ? ar ? `${arCount(cards, ["عميل واحد لديه", "عميلان لديهما", "عملاء لديهم", "عميلًا لديهم"])} بطاقة.` : `${cards} ${cards === 1 ? "customer has" : "customers have"} a card.`
      : ar ? `${arCount(cards, ["عميل واحد يحتفظ", "عميلان يحتفظان", "عملاء يحتفظون", "عميلًا يحتفظون"])} بأختامهم.` : `${cards} ${cards === 1 ? "customer keeps their" : "customers keep their"} stamps.`;
  return (
    <div className="grid gap-3" data-help="loyalty.program">
      {report}
      {wasOff && !program.enabled && <span className="sr-only" data-help="loyalty.was-off" />}
      <div data-help="loyalty.on" className="flex items-center justify-between gap-3">
        <div data-help={tickMark.help}>
          <p className="font-semibold">{program.enabled ? tr("Stamps are on", "الأختام مفعّلة") : tr("Stamps are off", "الأختام متوقفة")}</p>
          {have && <p className="text-sm text-muted-foreground">{have}</p>}
        </div>
        <Switch label={tr("Stamps are on", "الأختام مفعّلة")} checked={program.enabled} onCheckedChange={(enabled) => void save({ enabled })} />
      </div>
      {card}
      {program.enabled && !staffed && (
        <button type="button" onClick={onStaff} className="flex min-h-14 w-full items-center gap-3 border-b text-start text-sm font-semibold transition-transform active:scale-[0.99]">
          <Plus aria-hidden="true" className="size-5 shrink-0" /><span className="min-w-0 flex-1">{tr("Add staff to stamp at the counter", "أضف موظفين ليختموا على الكاونتر")}</span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 rtl:rotate-180" />
        </button>
      )}
      <div>
        <h2 className="border-b pb-1 text-sm text-muted-foreground">{tr("Rules", "القواعد")}</h2>
        <Line data-help="loyalty.rule-wait" name={tr("Time between two stamps", "الوقت بين ختمين")} value={gapWords(program.cooldownMinutes, ar)} onClick={() => openView("wait")} />
        <Line data-help="loyalty.rule-minimum" name={tr("Smallest order for a stamp", "أقل طلب يأخذ ختمًا")} value={minimumWords(program.minOrderMinor ?? 0, ar)} onClick={() => openView("minimum")} />
        <Line name={tr("Words under the phone box", "الكلام تحت خانة الرقم")} value={lineWords(program, ar)} onClick={() => openView("words")} />
        <Line data-help="loyalty.rule-group" name={tr("Friends ordering together", "طلب الأصحاب معًا")}
          value={(program.groupStamps ?? "owner") === "members" ? tr("A stamp for each friend with a number", "ختم لكل صاحب أضاف رقمه") : tr("One stamp, for who sends it", "ختم واحد لمن يرسل الطلب")} onClick={() => openView("group")} />
        <Line data-help="loyalty.rule-limits" name={tr("Cashier limits", "حدود الكاشير")} value={limitWords(program, ar)} onClick={() => openView("limits")} />
      </div>
    </div>
  );
}

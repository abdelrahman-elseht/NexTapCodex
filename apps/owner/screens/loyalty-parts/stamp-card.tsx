// Owns the Loyalty screen's Stamp card tab (docs/specs/ui-refactor/LOYALTY_SCREEN.md, L-5 and L-6): the switch with how many
// customers have a card, the card as customers see it with "Change", and one line per rule that shows its value and opens
// its own page (rule-pages.tsx). Every change saves by itself (use-program-save.ts).
import { Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { arCount } from "@/apps/shared/plural";
import type { ContextProps } from "../../types";
import type { Program } from "../counter/counter-api";
import { Switch } from "../live-editor/editors/controls";
import { Line, StampRow, type LoyaltyView, type Saved } from "./bits";
import { RulePage } from "./rule-pages";
import { gapWords, inSentence, limitWords, lineWords, minimumWords, stampsWords } from "./rules";
import { useProgramSave } from "./use-program-save";

type Props = ContextProps & {
  program: Program; cards: number | null; view: LoyaltyView | null; openView: (view: LoyaltyView) => void; back: () => void;
  tell: (saved: Saved | null) => void; onSaved: (program: Program) => void;
};

/** "8 stamps = a free coffee". */
export const offerWords = (needed: number, program: Program, ar: boolean) => `${stampsWords(needed, ar)} = ${ar ? program.rewardAr : inSentence(program.rewardEn)}`;

export function StampCard({ businessId, pageId, locale, program, cards, view, openView, back, tell, onSaved }: Props) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const { save, state } = useProgramSave({ businessId, pageId, locale, tell, onSaved });
  if (view && view !== "move" && view !== "person" && view !== "add" && view !== "phone") return <RulePage locale={locale} view={view} program={program} state={state} save={(patch) => void save(patch)} back={back} />;

  // For the lessons: whether stamps are on, so they skip what is already done.
  const tickMark = program.enabled ? { help: "loyalty.is-on" as const } : { help: "loyalty.is-off" as const };
  const have = cards === null ? null : ar
    ? `${arCount(cards, ["عميل واحد لديه", "عميلان لديهما", "عملاء لديهم", "عميلًا لديهم"])} بطاقة.`
    : `${cards} ${cards === 1 ? "customer has" : "customers have"} a card.`;
  return (
    <div className="grid gap-3" data-help="loyalty.program">
      <div data-help="loyalty.on" className="flex items-center justify-between gap-3">
        <div data-help={tickMark.help}>
          <p className="font-semibold">{program.enabled ? tr("Stamps are on", "الأختام مفعّلة") : tr("Stamps are off", "الأختام متوقفة")}</p>
          {have && <p className="text-sm text-muted-foreground">{have}</p>}
        </div>
        <Switch label={tr("Stamps are on", "الأختام مفعّلة")} checked={program.enabled} onCheckedChange={(enabled) => void save({ enabled })} />
      </div>
      <div className="grid gap-3 rounded-2xl bg-muted p-4">
        <StampRow filled={Math.min(5, program.stampsNeeded - 1)} needed={program.stampsNeeded} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">{offerWords(program.stampsNeeded, program, ar)}</p>
          <Button type="button" variant="outline" size="touch" data-help="loyalty.change" onClick={() => openView("free")}><Pencil aria-hidden="true" />{tr("Change", "تغيير")}</Button>
        </div>
      </div>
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

// Owns how one customer's card looks on the owner's screen: name, last digits, a waiting free item, the stamp circles and
// how many are left. Presses and requests belong to customers.tsx and move-card.tsx.
import { Gift } from "lucide-react";
import { StampRow } from "./bits";
import { bareName, inSentence, towardNext, type CardCount } from "./rules";

export function CustomerCard({ ar, card, firstName, last3, reward, fresh }: { ar: boolean; card: CardCount; firstName: string | null; last3: string; reward: string; fresh?: number | null }) {
  const filled = towardNext(card);
  const left = Math.max(0, card.stampsNeeded - filled);
  const ready = card.rewardsReady;
  return (
    <div className="grid gap-3 rounded-2xl bg-muted p-4" data-testid="loyalty-card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 break-words text-lg font-semibold">{firstName ?? (ar ? "بدون اسم" : "No name")}</h2>
        <p className="shrink-0 text-sm text-muted-foreground">{ar ? "الرقم ينتهي بـ " : "number ends "}<bdi dir="ltr">{last3}</bdi></p>
      </div>
      {ready > 0 && (
        <p className="flex items-center gap-2 rounded-xl bg-background px-4 py-3 text-sm font-semibold">
          <Gift aria-hidden="true" className="size-5 shrink-0" />
          {ready === 1
            ? (ar ? `هدية واحدة في الانتظار: ${reward}` : `1 ${bareName(reward)} is waiting`)
            : (ar ? `هدايا في الانتظار: ${ready} × ${reward}` : `${ready} × ${bareName(reward)} waiting`)}
        </p>
      )}
      <StampRow filled={filled} needed={card.stampsNeeded} fresh={fresh ?? null} />
      <p className="text-sm font-semibold">{left === 0
        ? (ar ? `${reward} مع الختم التالي` : `${reward} with the next stamp`)
        : ar ? `باقي ${left} على ${reward}` : `${left} more ${left === 1 ? "stamp" : "stamps"} for ${inSentence(reward)}`}</p>
    </div>
  );
}

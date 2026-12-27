// Owns the last 14 days under the search on the Loyalty Customers tab (docs/specs/ui-refactor/LOYALTY_SCREEN.md, "The last
// 14 days"): the stamps to check, then one switch between a line per staff member and a line per day, days without stamps
// shown as 0. Reads only the summary the screen already has; nothing is requested or saved here.
import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { arCount } from "@/apps/shared/plural";
import { cn } from "@/apps/shared/utils";

// flags: a cashier who gave the same card more than 5 stamps in 7 days. since: the first of the 14 days, on the cafe's calendar.
export type Summary = { since: string; days: Array<{ day: string; stamps: number; rewards: number; undone: number }>;
  cashiers: Array<{ name: string; stamps: number; rewards: number; undone: number }>; cards: number;
  flags?: Array<{ day: string; name: string; stamps: number; last3: string; firstName: string | null }> };

type Count = { stamps: number; rewards: number; undone: number };
const none: Count = { stamps: 0, rewards: 0, undone: 0 };
const DAY = 86_400_000;

/** Every day from `since` for 14 days, newest first; a day with no record counts 0. */
export function fourteenDays(since: string, days: Summary["days"]): Array<Count & { day: string }> {
  const start = Date.parse(`${since}T00:00:00Z`);
  const seen = new Map(days.map((one) => [one.day, one]));
  const end = Math.max(start + 13 * DAY, ...days.map((one) => Date.parse(`${one.day}T00:00:00Z`)));
  return Array.from({ length: Math.round((end - start) / DAY) + 1 }, (_, back) => {
    const day = new Date(end - back * DAY).toISOString().slice(0, 10);
    return seen.get(day) ?? { day, ...none };
  });
}

/** The name the server stores for a stamp given in the owner's app (routes/owner-loyalty.ts). */
export const staffName = (name: string, ar: boolean) => (name === "Owner app" && ar ? "تطبيق المالك" : name);

export function LastDays({ ar, summary, showCards }: { ar: boolean; summary: Summary; showCards: boolean }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [by, setBy] = useState<"staff" | "day">("staff");
  // Only the newest check is open, so the staff table stays on the first screen however many there are.
  const [everyFlag, setEveryFlag] = useState(false);
  const flags = summary.flags ?? [];
  const more = flags.length - 1;
  // A day is a date with no time: written in UTC so the device's zone cannot move it.
  const written = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(ar ? "ar-EG-u-nu-latn" : "en-GB", { ...options, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
  const all = fourteenDays(summary.since, summary.days);
  const dayName = (day: string, back: number) => back === 0 ? tr("Today", "اليوم") : back === 1 ? tr("Yesterday", "أمس")
    : written(day, { weekday: ar ? "long" : "short", day: "numeric", month: ar ? "long" : "short" });
  const total = summary.days.reduce((sum, one) => ({ stamps: sum.stamps + one.stamps, rewards: sum.rewards + one.rewards, undone: sum.undone + one.undone }), none);

  const table = (first: string, rows: Array<Count & { id: string; name: string }>, sum?: Count) => (
    <table className="w-full table-fixed text-sm tabular-nums">
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          <th scope="col" className="pb-1 text-start font-normal">{first}</th>
          {[tr("Stamps", "الأختام"), tr("Free", "الهدايا"), tr("Undone", "ملغاة")].map((column) => <th key={column} scope="col" className="w-16 pb-1 font-normal">{column}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className={cn("border-b", !row.stamps && !row.rewards && !row.undone && "text-muted-foreground")}>
            <th scope="row" className="truncate py-2 text-start font-medium">{row.name}</th>
            <td className="text-center font-semibold">{row.stamps}</td>
            <td className="text-center">{row.rewards || "–"}</td>
            <td className="text-center">{row.undone || "–"}</td>
          </tr>
        ))}
        {sum && (
          <tr className="bg-muted font-semibold">
            <th scope="row" className="rounded-s-lg py-2 ps-3 text-start">{tr("All", "الكل")}</th>
            <td className="text-center">{sum.stamps}</td>
            <td className="text-center">{sum.rewards}</td>
            <td className="rounded-e-lg text-center">{sum.undone}</td>
          </tr>
        )}
      </tbody>
    </table>
  );

  return (
    <section className="mt-2 grid gap-3" aria-label={tr("Last 14 days", "آخر 14 يومًا")} data-help="tour.loyalty.summary">
      {flags.length ? (
        <div className="grid gap-1 rounded-2xl bg-warning/15 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-warning-foreground"><TriangleAlert aria-hidden="true" className="size-4 shrink-0" />{tr("Check these stamps", "راجع هذه الأختام")}</p>
          <ul className="grid gap-2" aria-label={tr("Stamps to check", "أختام تحتاج مراجعة")}>
            {(everyFlag ? flags : flags.slice(0, 1)).map((flag) => {
              const guest = flag.firstName;
              const when = written(flag.day, { weekday: "long", day: "numeric", month: "long" });
              return (
                <li key={`${flag.day}${flag.name}${flag.last3}`}>
                  {ar ? <>{flag.name}: {arCount(flag.stamps, ["ختم واحد", "ختمان", "أختام", "ختمًا"])} {guest ? `للعميل ${guest}` : "لعميل"} (رقمه ينتهي بـ <bdi dir="ltr">{flag.last3}</bdi>) في 7 أيام. {when}.</>
                    : <>{flag.name} gave {guest ?? "a customer"} (number ends {flag.last3}) {flag.stamps} {flag.stamps === 1 ? "stamp" : "stamps"} in 7 days. {when}.</>}
                </li>
              );
            })}
          </ul>
          {more > 0 && !everyFlag && (
            <button type="button" className="min-h-11 justify-self-start font-semibold underline underline-offset-4" onClick={() => setEveryFlag(true)}>
              {tr(`Show ${more} more`, `عرض ${more} أخرى`)}
            </button>
          )}
        </div>
      ) : null}
      <h2 className="text-lg font-semibold">{tr("Last 14 days", "آخر 14 يومًا")}</h2>
      {summary.days.length ? <>
        <div role="group" aria-label={tr("Show", "عرض")} className="grid grid-cols-2 gap-2">
          {(["staff", "day"] as const).map((one) => (
            <button key={one} type="button" aria-pressed={by === one} onClick={() => setBy(one)}
              className={cn("min-h-12 rounded-lg px-2 text-sm font-medium transition-transform active:scale-[0.98]", by === one ? "bg-primary text-primary-foreground" : "bg-muted")}>
              {one === "staff" ? tr("By staff", "حسب الموظف") : tr("By day", "حسب اليوم")}
            </button>
          ))}
        </div>
        <div key={by} className="nx-open">
          {by === "staff"
            ? table(tr("Staff", "الموظف"), summary.cashiers.map((one) => ({ ...one, id: one.name, name: staffName(one.name, ar) })), total)
            : table(tr("Day", "اليوم"), all.map((one, back) => ({ ...one, id: one.day, name: dayName(one.day, back) })))}
        </div>
      </> : <p className="text-sm">{tr("No stamps yet.", "لا توجد أختام بعد.")}</p>}
      {showCards && (
        <p className="text-sm text-muted-foreground">{summary.cards === 0 ? tr("No customer has a card yet.", "لا يوجد عميل لديه بطاقة بعد.")
          : ar ? `${arCount(summary.cards, ["عميل واحد لديه", "عميلان لديهما", "عملاء لديهم", "عميلًا لديهم"])} بطاقة.`
            : `${summary.cards} ${summary.cards === 1 ? "customer has" : "customers have"} a card.`}</p>
      )}
    </section>
  );
}

// Owns the "Chosen times" window of the "ways" screen: which ways the times are for, the week as groups of days, and one
// group's days, times or closed. It changes only the copy the screen holds; the screen writes it. Excludes the choice
// between while open, day and night and chosen times (ways.tsx) and the rules (ways-model.ts).
import { useState } from "react";
import { CalendarDays, Pencil, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { Switch } from "../../live-editor/editors/controls";
import { TimeBoxes } from "../../live-editor/editors/hours-editor";
import { modeWord } from "../../live-editor/ordering/words";
import type { OrderMode } from "../../live-editor/editors/order-times-model";
import type { OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";
import type { Locale } from "../../onboarding/types";
import { SetupSheet } from "./setup-sheet";
import { dayGroups, dayName, setDays, WEEK, weekOfWay } from "./ways-model";

type Editing = { days: number[]; open: boolean; start: string; end: string };

export function ChosenTimes({ locale, open, ways, booking, times, onChange, onClose }: {
  locale: Locale; open: boolean; ways: readonly OrderMode[]; booking: boolean; times: OrderTimes; onChange: (next: OrderTimes) => void; onClose: () => void;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const [who, setWho] = useState<OrderMode | "all">("all");
  const [editing, setEditing] = useState<Editing | null>(null);
  const chosen = who !== "all" && ways.includes(who) ? who : "all";
  const targets = chosen === "all" ? ways : [chosen];
  const week = targets[0] ? weekOfWay(times, targets[0]) : [];
  const agreed = targets.every((way) => JSON.stringify(weekOfWay(times, way)) === JSON.stringify(week));
  const groups = dayGroups(week, locale);

  /** Shows the day's pick and puts it on the week of every way chosen. */
  function apply(next: Editing) {
    setEditing(next);
    if (!next.days.length) return;
    const made = setDays(week, next.days, next);
    onChange({ ...times, ...Object.fromEntries(targets.map((way) => [way, { kind: "own", week: made }])) });
  }
  const chip = (on: boolean) => cn("min-h-11 rounded-xl px-3 text-sm outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 motion-reduce:transition-none",
    on ? "bg-foreground font-semibold text-background" : "bg-muted");
  const close = () => { setEditing(null); onClose(); };

  return (
    <SetupSheet open={open} locale={locale} title={t("Chosen times", "مواعيد محددة")} onClose={close}>
      {ways.length > 1 && !editing && (
        <div className="grid gap-1.5">
          <p className="text-sm font-semibold text-muted-foreground">{t("For", "لأي طلبات")}</p>
          <div role="radiogroup" aria-label={t("For", "لأي طلبات")} className="flex flex-wrap gap-2">
            {(["all", ...ways] as const).map((way) => (
              <button key={way} type="button" role="radio" aria-checked={chosen === way} data-for={way} className={chip(chosen === way)} onClick={() => setWho(way)}>
                {way === "all" ? t("All ways", "كل الطرق") : modeWord(locale, way, booking)}
              </button>
            ))}
          </div>
        </div>
      )}
      {!editing ? (
        <>
          {!agreed && <p role="status" className="text-sm text-muted-foreground">{t("The times differ now. A change here sets all of them.", "المواعيد تختلف حسب الطريقة الآن. أي تغيير هنا يطبَّق عليها كلها.")}</p>}
          <ul className="grid">
            {groups.map((group) => (
              <li key={group.days.join()} className="flex min-h-14 items-center gap-3 border-b py-1.5 last:border-b-0" data-group={group.days.join("-")}>
                <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><CalendarDays className="size-5" /></span>
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold">{group.name}</span>
                  <span className="text-sm text-muted-foreground">{group.times}</span>
                </span>
                <button type="button" aria-label={`${t("Change", "غيّر")}: ${group.name}`} className="grid size-11 shrink-0 place-content-center rounded-[10px] border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  onClick={() => setEditing({ days: group.days, open: group.open, start: group.start, end: group.end })}><Pencil aria-hidden="true" className="size-4" /></button>
              </li>
            ))}
          </ul>
          {week.length === 0 && <p role="status" className="text-sm font-medium text-destructive">{t("No day is on, so guests cannot order at all.", "لا يوجد يوم مفعّل، فلن يستطيع العملاء الطلب.")}</p>}
          <Button type="button" variant="secondary" size="touch" className="h-12" data-add-days
            onClick={() => setEditing({ days: [], open: true, start: groups[0]?.start ?? "09:00", end: groups[0]?.end ?? "17:00" })}>
            <Plus aria-hidden="true" />{t("Different hours for some days", "مواعيد مختلفة لبعض الأيام")}
          </Button>
          <Button type="button" size="touch-lg" className="w-full text-base font-semibold" onClick={close}>{t("Done", "تم")}</Button>
        </>
      ) : (
        <>
          <div role="group" aria-label={t("Days", "الأيام")} className="grid grid-cols-3 gap-1.5 min-[360px]:grid-cols-4">
            {WEEK.map((day) => (
              <button key={day} type="button" data-weekday={day} aria-pressed={editing.days.includes(day)} className={cn(chip(editing.days.includes(day)), "px-0.5")}
                onClick={() => apply({ ...editing, days: editing.days.includes(day) ? editing.days.filter((each) => each !== day) : [...editing.days, day] })}>{dayName(day, locale)}</button>
            ))}
          </div>
          {!editing.days.length && <p role="status" className="text-sm text-muted-foreground">{t("Press the days first.", "اختر الأيام أولًا.")}</p>}
          {editing.open && <TimeBoxes locale={locale} of="" pen start={editing.start} end={editing.end} onChange={(patch) => apply({ ...editing, ...patch })} />}
          <div className="flex min-h-12 items-center justify-between gap-3">
            <span className="text-sm font-semibold">{t("No orders these days", "لا طلبات في هذه الأيام")}</span>
            <Switch label={t("No orders these days", "لا طلبات في هذه الأيام")} checked={!editing.open} onCheckedChange={(closed) => apply({ ...editing, open: !closed })} />
          </div>
          <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-days-done onClick={() => setEditing(null)}>{t("Done", "تم")}</Button>
        </>
      )}
    </SetupSheet>
  );
}

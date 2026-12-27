// Owns the opening hours editor as day groups (hours-groups.ts): a finished group is one line that opens again; the open editor picks days
// ("Every day" or one by one) and one opening and closing time; closed days are listed. Times are written only once both are set, so no
// hours the owner did not set are ever saved, and only the picked days change. A week the AI read is red until Confirm; text it read that
// is not a week is a red hint. Excludes where the week is stored (hours-week.ts), the reading of text (hours-text.ts) and saving (use-onboarding.ts).
import { useId, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { DAY_NAMES } from "@/apps/owner/screens/live-editor/editors/hours-model";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { OnboardingCopy } from "../copy";
import { LOOK } from "../field-row";
import { closedDays, closeDays, completeTimes, dayRangeLabel, groupRows, openDays, timeRangeLabel, WEEK_ORDER } from "../hours-groups";
import { DAY_CHIP_NAMES, emptyWeek, weekOf, withWeek, type DayRow, type DayTimes } from "../hours-week";
import type { FieldStatus, Locale } from "../types";

type Props = {
  t: OnboardingCopy; locale: Locale; model: ProfileModel; status: FieldStatus; hint: string;
  onEdit: (change: (model: ProfileModel) => ProfileModel) => void; onConfirm: () => void;
};

/** The days being edited and the times typed for them, kept apart from the saved week until both times are set. */
type Editor = DayTimes & { days: number[] };
const NEW_GROUP: Editor = { days: [], start: "", end: "" };
const CHIP = "min-h-11 rounded-[10px] px-1 text-sm";
const chipLook = (on: boolean) => (on ? "bg-foreground font-semibold text-background" : "bg-muted text-foreground");

export function HoursField({ t, locale, model, status, hint, onEdit, onConfirm }: Props) {
  const h = t.page.hours;
  const ids = useId();
  const order = WEEK_ORDER[locale];
  const rows = weekOf(model) ?? emptyWeek();
  const all = groupRows(rows, order);
  // Until the owner opens or adds one: an empty editor for a week with no hours, the one group open when there is one, else lines only.
  const [chosen, setChosen] = useState<Editor | null | undefined>(undefined);
  const editor = chosen !== undefined ? chosen : all.length === 0 ? NEW_GROUP : all.length === 1 ? all[0]! : null;
  const groups = groupRows(rows, order, editor?.days);
  const closed = all.length ? closedDays(rows, order, editor?.days) : [];
  const names = DAY_NAMES[locale];
  const write = (edit: (week: DayRow[]) => DayRow[]) => onEdit((current) => withWeek(current, edit(weekOf(current) ?? emptyWeek())));
  const apply = (next: Editor) => { setChosen(next); if (completeTimes(next) && next.days.length) write((week) => openDays(week, next.days, next)); };
  const toggle = (day: number) => {
    if (!editor) return;
    if (!editor.days.includes(day)) return apply({ ...editor, days: [...editor.days, day] });
    setChosen({ ...editor, days: editor.days.filter((item) => item !== day) });
    if (completeTimes(editor)) write((week) => closeDays(week, [day]));
  };
  const retime = (patch: Partial<DayTimes>) => {
    if (!editor) return;
    const next = { ...editor, ...patch };
    // times typed first, on a week with no hours at all, stand for every day
    apply(completeTimes(next) && !next.days.length && !all.length ? { ...next, days: [...order] } : next);
  };
  const note = editor && completeTimes(editor) ? (editor.start === editor.end ? h.allDay : editor.end < editor.start ? h.afterMidnight : "") : "";
  const waitingTimes = Boolean(editor?.days.length) && !completeTimes(editor!);
  return (
    <div className={`grid gap-3 ${status === "unsure" ? `rounded-[10px] p-3 ${LOOK.unsure.input}` : ""}`} data-field-status={status} data-field="hours">
      {status === "unsure" && <p className="text-sm font-semibold text-red-800">{t.page.tags.unsure}</p>}
      {hint && !all.length && <p role="status" className="text-sm text-red-800">{h.read(hint)}</p>}
      {groups.length > 0 && (
        <ul className="grid">
          {groups.map((group) => (
            <li key={group.days.join()} className="border-b">
              <button type="button" aria-expanded={false} onClick={() => setChosen(group)} className="flex min-h-[60px] w-full items-center gap-3 py-2 text-start" data-group-days={group.days.join()}>
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold">{dayRangeLabel(group.days, locale)}</span>
                  <span className="text-sm text-muted-foreground">{timeRangeLabel(group, locale)}</span>
                </span>
                <ChevronDown aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editor && (
        <div className="grid gap-3" data-hours-editor>
          <div role="group" aria-label={h.days} className="grid grid-cols-4 gap-1.5">
            <button type="button" aria-pressed={editor.days.length === 7} onClick={() => apply({ ...editor, days: [...order] })} className={`${CHIP} ${chipLook(editor.days.length === 7)}`}>{h.everyDay}</button>
            {order.map((day) => (
              <button key={day} type="button" aria-pressed={editor.days.includes(day)} aria-label={names[day]} data-day={day} onClick={() => toggle(day)}
                className={`${CHIP} ${chipLook(editor.days.includes(day))}`}>{DAY_CHIP_NAMES[locale][day]}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {(["start", "end"] as const).map((key) => (
              <label key={key} htmlFor={`${ids}-${key}`} className="grid gap-1.5 text-sm font-semibold">
                {key === "start" ? h.open : h.close}
                <Input id={`${ids}-${key}`} type="time" step={900} dir="ltr" value={editor[key]} className="h-12 rounded-[10px] px-3 text-base font-normal" onChange={(event) => retime({ [key]: event.target.value })} />
              </label>
            ))}
          </div>
          {note && <p className="text-[13px] text-muted-foreground">{note}</p>}
          {!editor.days.length && <p className="text-[13px] text-muted-foreground">{h.pickDays}</p>}
          {waitingTimes && <p role="status" className="text-[13px] text-muted-foreground">{h.needTimes}</p>}
        </div>
      )}
      {closed.length > 0 && (
        <div className="grid min-h-[60px] content-center border-b py-2" data-closed-days={closed.join()}>
          <span className="font-semibold">{dayRangeLabel(closed, locale)}</span>
          <span className="text-sm text-muted-foreground">{h.closed}</span>
        </div>
      )}
      {all.length > 0 && !(editor && !editor.days.length) && (
        <Button type="button" variant="secondary" size="touch" className="h-[46px] rounded-[10px] text-[15px] font-semibold" onClick={() => setChosen(NEW_GROUP)}><Plus aria-hidden="true" />{h.addGroup}</Button>
      )}
      {status === "unsure" && <Button type="button" size="touch" className="h-12 justify-self-start px-4 text-sm font-semibold" onClick={onConfirm}>{t.confirmField}</Button>}
    </div>
  );
}

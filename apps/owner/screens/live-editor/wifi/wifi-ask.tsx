// Owns "What do you ask before the password?": the questions of the form guests fill first, one open at a time, adding
// one, and how long the answers are kept. A move, a removal or a switch saves at once; typed words when their question is
// closed or on Done. Excludes the network (wifi-screen.tsx) and the answers themselves (../../leads.tsx).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { plainBox, readWhole } from "@/apps/owner/number-text";
import { pick, type Locale } from "../copy";
import { Segmented, SwitchRow } from "../editors/controls";
import { useCloseWarning, useLeaveAsk, viewToo } from "../leave-ask";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import type { ProfileModel } from "../profile-model";
import { TextBox, ValueLine } from "../question-screen/answers";
import { QuestionScreen, type SaveState } from "../question-screen/question-screen";
import { daysOk, MAX_FIELDS, type FieldType, type WifiField, type WifiForm, type WifiReset } from "./use-wifi";
import type { WifiWindow } from "./wifi-picture";

const TYPES: Array<{ value: FieldType; en: string; ar: string }> = [
  { value: "text", en: "Text", ar: "نص" },
  { value: "phone", en: "Phone", ar: "هاتف" },
  { value: "email", en: "Email", ar: "بريد" },
  { value: "number", en: "Number", ar: "رقم" },
];
const NOTHING = {} as ProfileModel;

export function WifiAsk({ locale, language, form, state, save, settled, clashed, reset, picture, corner, onBack, onAnswers }: {
  locale: Locale; language: string; form: WifiForm; state: SaveState; save: (next: WifiForm) => Promise<boolean>;
  settled: () => Promise<boolean>;
  /** Another phone saved first and the owner has not chosen yet; `reset` carries what was chosen. */
  clashed: boolean; reset: WifiReset;
  picture: (shown: WifiWindow) => ReactNode; corner?: ReactNode; onBack: () => void; onAnswers: () => void;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [fields, setFields] = useState<WifiField[]>(form.fields);
  const [days, setDays] = useState(String(form.retentionDays));
  const [open, setOpen] = useState<string | null>(null);
  const [daysOpen, setDaysOpen] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!reset.form) return;
    setFields(reset.form.fields);
    setDays(String(reset.form.retentionDays));
    setOpen(null);
  }, [reset.version]);

  const kept = readWhole(days);
  const keep = typeof kept === "number" && daysOk(kept) ? kept : null;
  const good = keep !== null && fields.every((field) => field.label.trim());
  const draft: WifiForm = { ...form, fields, retentionDays: keep ?? form.retentionDays };
  const changed = keep === null || JSON.stringify(fields.map((field) => ({ ...field, label: field.label.trim() }))) !== JSON.stringify(form.fields) || keep !== form.retentionDays;

  /** Saves what is on the screen, when every question has words and the days are right. */
  async function commit(next: WifiField[] = fields): Promise<boolean> {
    if (keep === null || next.some((field) => !field.label.trim())) return false;
    if (JSON.stringify(next) === JSON.stringify(form.fields) && keep === form.retentionDays) return settled();
    return save({ ...form, fields: next, retentionDays: keep });
  }
  const leaving = useRef(() => {});
  leaving.current = () => { if (changed && good) void commit(); };
  useEffect(() => () => { leaving.current(); }, []);
  useSaveOnPageLeave(() => leaving.current());
  const leave = useLeaveAsk({ open: true, visit: 1, working: NOTHING }, NOTHING, locale, onBack, viewToo);
  const failed = state.status === "error";
  useEffect(() => { if ((changed && !good) || clashed || failed) leave.typed(); else leave.stored(); });
  useCloseWarning(() => changed || failed);

  const change = (next: WifiField[]) => { setFields(next); void commit(next); };
  const update = (name: string, patch: Partial<WifiField>) => fields.map((field) => (field.name === name ? { ...field, ...patch } : field));
  function move(index: number, step: -1 | 1) {
    const next = [...fields];
    [next[index], next[index + step]] = [next[index + step]!, next[index]!];
    change(next);
  }

  return (
    <>
      <QuestionScreen locale={locale} testId="page-wifi-ask" corner={corner} onBack={leave.request} save={state} title={t("What do you ask before the password?", "ماذا تطلب من العميل قبل كلمة المرور؟")}
        picture={picture({ side: "form", language, fields: draft.fields })}
        onDone={async () => {
          setChecked(true);
          if (!good) { setOpen(fields.find((field) => !field.label.trim())?.name ?? null); setDaysOpen(keep === null); return false; }
          const ok = await commit();
          if (ok) onBack();
          return ok;
        }}
        foot={(
          <>
            <div>
              <ValueLine help="tour.ask.days" label={keep === 1 ? t("Answers are deleted after 1 day", "تُحذف الإجابات بعد يوم واحد") : t(`Answers are deleted after ${keep ?? form.retentionDays} days`, `تُحذف الإجابات بعد ${keep ?? form.retentionDays} أيام`)}
                open={daysOpen} onPress={() => setDaysOpen(!daysOpen)} />
              {daysOpen && (
                <div className="pb-3">
                  <TextBox id="wifi-retention" label={t("Days to keep them, 1 to 7", "عدد أيام الاحتفاظ، من 1 إلى 7")} inputMode="numeric" dir="ltr" value={days}
                    error={keep === null ? t("Keep visitor data from 1 to 7 days.", "احتفظ ببيانات الزوار من 1 إلى 7 أيام.") : undefined}
                    onChange={(event) => setDays(plainBox(event.currentTarget))} onBlur={() => void commit()} />
                </div>
              )}
            </div>
            <ValueLine help="tour.ask.answers" label={t("See the answers", "عرض الإجابات")} onPress={onAnswers} />
          </>
        )}>
        <ul className="grid divide-y" data-help="wifi.form">
          {fields.map((field, index) => {
            const shown = open === field.name;
            return (
              <li key={field.name}>
                <button type="button" data-help="tour.ask.question" aria-expanded={shown} onClick={() => { if (shown) void commit(); setOpen(shown ? null : field.name); }}
                  className="flex min-h-14 w-full items-center gap-2 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="min-w-0 flex-1 truncate font-semibold"><bdi>{field.label || t("New question", "سؤال جديد")}</bdi></span>
                  <span className="shrink-0 text-sm text-muted-foreground">{field.required ? t("Must fill", "إلزامي") : t("Can skip", "اختياري")}</span>
                  {shown ? <ChevronDown aria-hidden="true" className="size-5 shrink-0" /> : <Pencil aria-hidden="true" className="size-5 shrink-0" />}
                </button>
                {shown && (
                  <div className="grid gap-3 pb-3">
                    <TextBox id={`wifi-question-${field.name}`} label={t("What you ask", "ماذا تسأل")} value={field.label} maxLength={80} autoFocus={!field.label}
                      placeholder={t("For example: Birthday", "مثال: تاريخ الميلاد")} error={checked && !field.label.trim() ? t("Write the question.", "اكتب السؤال.") : undefined}
                      onChange={(event) => setFields(update(field.name, { label: event.target.value }))} onBlur={() => void commit()} />
                    <div data-help="tour.ask.type"><Segmented label={t("Type", "النوع")} value={field.type} options={TYPES.map((type) => ({ value: type.value, label: pick(locale, type.en, type.ar) }))}
                      onChange={(type) => change(update(field.name, { type }))} /></div>
                    <div data-help="tour.ask.must"><SwitchRow checked={field.required} onCheckedChange={(required) => change(update(field.name, { required }))} label={t("They must fill it", "يجب ملؤه")} /></div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="touch-icon" disabled={index === 0} aria-label={t("Move up", "تحريك لأعلى")} onClick={() => move(index, -1)}><ArrowUp aria-hidden="true" /></Button>
                      <Button type="button" variant="outline" size="touch-icon" disabled={index === fields.length - 1} aria-label={t("Move down", "تحريك لأسفل")} onClick={() => move(index, 1)}><ArrowDown aria-hidden="true" /></Button>
                      <Button type="button" variant="ghost" className="ms-auto min-h-11 text-destructive" onClick={() => { setOpen(null); change(fields.filter((entry) => entry.name !== field.name)); }}>
                        <Trash2 aria-hidden="true" />{t("Remove this question", "احذف هذا السؤال")}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <Button type="button" variant="secondary" className="min-h-14 w-full text-base font-semibold" data-help="tour.ask.add" disabled={fields.length >= MAX_FIELDS}
          onClick={() => {
            const name = `field_${crypto.randomUUID().slice(0, 8)}`;
            setChecked(false);
            setFields([...fields, { name, type: "text", required: false, label: "" }]);
            setOpen(name);
          }}>
          {t("+ Add a question", "+ إضافة سؤال")}
        </Button>
      </QuestionScreen>
      {leave.question}
    </>
  );
}

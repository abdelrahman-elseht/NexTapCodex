// Owns the pages a stamp card line opens: one page for each rule, with the same choices as before, and the frame of "What
// is free?" and its picker (free-pages.tsx). A typed value saves when its box is left (or the page is closed); a wrong one turns its own box red with the reason and is not
// saved (L-6).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { plainBox } from "../../number-text";
import { arMinuteWord } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import type { Program } from "../counter/counter-api";
import { minorFromTyped, typedFromMinor } from "../loyalty-minimum";
import { SubHead, type LoyaltyView, type RuleView } from "./bits";
import type { Menu } from "./free-item";
import { FreeItem, PickItem } from "./free-pages";
import type { GiftPick } from "./gift-model";
import { gapFactor, gapLimits, gapShown, limits, programLine, wholeIn, type GapUnit } from "./rules";
import type { SaveState } from "./use-program-save";

type Page = { locale: "en" | "ar"; program: Program; state: SaveState; save: (patch: Partial<Program>) => void; back: () => void };

type Props = Page & {
  view: RuleView; businessId: string; pageId: string; menu: Menu | null | undefined; retry: () => void; openView: (view: LoyaltyView) => void;
  /** A free item picked: saved, turning stamps on too from "Turn stamps on" (view "start"). */
  pick: (words: GiftPick) => void;
};

export function RulePage({ view, businessId, pageId, menu, retry, openView, pick, ...page }: Props) {
  const tr = (en: string, ar: string) => (page.locale === "ar" ? ar : en);
  const free = { ...page, businessId, pageId, menu, retry };
  const picker: [string, ReactNode] = [tr("Pick the gift", "اختر الهدية"), <PickItem {...free} onPick={pick} />];
  const [title, body]: [string, ReactNode] = view === "free" ? [tr("What is the gift?", "ما الهدية؟"), <FreeItem {...free} openView={openView} />]
    : view === "pick" || view === "start" ? picker
    : view === "wait" ? [tr("Time between two stamps", "الوقت بين ختمين"), <Wait {...page} />]
    : view === "minimum" ? [tr("Smallest order for a stamp", "أقل طلب يأخذ ختمًا"), <Minimum {...page} />]
    : view === "words" ? [tr("Words under the phone box", "الكلام تحت خانة الرقم"), <Words {...page} />]
    : view === "group" ? [tr("Friends ordering together", "طلب الأصحاب معًا"), <Group {...page} />]
    : [tr("Cashier limits", "حدود الكاشير"), <Limits {...page} />];
  return (
    <div className="nx-open grid content-start gap-4" data-testid="loyalty-rule">
      <SubHead ar={page.locale === "ar"} title={title} onBack={page.back} />
      {body}
    </div>
  );
}

/** A box's typed text: follows the saved value until typed in, and is saved when left, on Enter, and when the page closes. */
function useBox(saved: string, commit: (text: string) => boolean) {
  const [text, setText] = useState(saved);
  const [bad, setBad] = useState(false);
  const last = useRef(saved);
  useEffect(() => {
    const before = last.current;
    last.current = saved;
    setText((now) => (now === before ? saved : now));
  }, [saved]);
  const done = () => { setBad(!commit(text)); };
  const latest = useRef(() => {});
  latest.current = () => { if (text !== last.current) commit(text); };
  useEffect(() => () => latest.current(), []);
  return {
    text, bad, done,
    type: (next: string) => { setText(next); setBad(false); },
    keys: (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === "Enter") event.currentTarget.blur(); },
  };
}

const note = "rounded-2xl bg-muted p-4 text-sm";
const label = "grid gap-1 text-sm font-semibold";
const wrong = (show: boolean, words: string) => show && <span role="alert" className="text-sm font-normal text-destructive">{words}</span>;

function Wait({ locale, program, state, save }: Page) {
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const [unit, setUnit] = useState<GapUnit>(() => gapShown(program.cooldownMinutes).unit);
  const saved = program.cooldownMinutes % gapFactor[unit] === 0 ? String(program.cooldownMinutes / gapFactor[unit]) : gapShown(program.cooldownMinutes).text;
  const box = useBox(saved, (text) => {
    const value = wholeIn(text, gapLimits(unit));
    if (value === null) return false;
    save({ cooldownMinutes: value * gapFactor[unit] });
    return true;
  });
  // Switching units converts the typed number when it converts to a whole one; otherwise the box is cleared.
  const switchUnit = (next: GapUnit) => {
    const value = wholeIn(box.text, [0, 99999]);
    const minutes = value === null ? null : value * gapFactor[unit];
    setUnit(next);
    box.type(minutes === null || minutes % gapFactor[next] !== 0 ? "" : String(minutes / gapFactor[next]));
  };
  return (
    <>
      <div className={label}><label htmlFor="loyalty-wait">{tr("Wait at least", "انتظر على الأقل")}</label>
        <div className="flex items-center gap-2">
          <Input id="loyalty-wait" data-help="loyalty.wait" data-help-state={state} className="h-12 w-28" type="text" inputMode="numeric" dir="ltr" value={box.text} aria-invalid={box.bad || undefined}
            onChange={(event) => box.type(plainBox(event.target))} onBlur={box.done} onKeyDown={box.keys} />
          <select aria-label={tr("Unit", "الوحدة")} className="h-12 rounded-md border bg-background px-2 text-sm font-normal" value={unit} onChange={(event) => switchUnit(event.target.value as GapUnit)}>
            <option value="min">{tr("minutes", "دقائق")}</option><option value="h">{tr("hours", "ساعات")}</option><option value="d">{tr("days", "أيام")}</option>
          </select>
        </div>
        {wrong(box.bad, unit === "d" ? tr("Use 0 to 30 days.", "من ٠ إلى ٣٠ يومًا.") : unit === "h" ? tr("Use 0 to 720 hours (30 days).", "من ٠ إلى ٧٢٠ ساعة (٣٠ يومًا).")
          : tr("Use 0 to 43200 minutes (30 days).", "من ٠ إلى ٤٣٢٠٠ دقيقة (٣٠ يومًا)."))}
      </div>
      <p className={note}>{tr("After a stamp, the same card can't get another one until this time passes. This stops two stamps for one visit. 0 means no wait.",
        "بعد الختم لا تأخذ نفس البطاقة ختمًا آخر حتى تمر هذه المدة، حتى لا تُختم الزيارة مرتين. ٠ تعني بلا انتظار.")}</p>
    </>
  );
}

function Minimum({ locale, program, state, save }: Page) {
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const box = useBox(typedFromMinor(program.minOrderMinor ?? 0), (text) => {
    const minor = minorFromTyped(text);
    if (minor === null) return false;
    save({ minOrderMinor: minor });
    return true;
  });
  const typed = minorFromTyped(box.text);
  const amount = typed ? box.text.trim() : "50";
  return (
    <>
      <div className={label}><label htmlFor="loyalty-minimum">{tr("Order amount", "مبلغ الطلب")}</label>
        <div className="flex items-center gap-2">
          <Input id="loyalty-minimum" data-help="loyalty.minimum" data-help-state={state} className="h-12 w-40" type="text" inputMode="decimal" dir="ltr" value={box.text} placeholder="0" aria-invalid={box.bad || undefined}
            onChange={(event) => box.type(plainBox(event.target))} onBlur={box.done} onKeyDown={box.keys} />
          <span className="font-normal text-muted-foreground">{tr("in your page's money", "بعملة صفحتك")}</span>
        </div>
        {wrong(box.bad, tr("Write an amount up to 1,000,000, such as 150 or 150.50.", "اكتب مبلغًا حتى ١٬٠٠٠٬٠٠٠، مثل ١٥٠ أو ١٥٠٫٥٠."))}
      </div>
      <p className={note}>{tr(`An order under ${amount} gets no stamp. An order from your page is checked on its total without delivery. When the cashier stamps by phone number, they are asked if the bill reached ${amount}. Write 0 to stamp any order.`,
        `الطلب الأقل من ${amount} لا يأخذ ختمًا. طلب صفحتك يُحسب على إجماليه بدون التوصيل. وعند الختم برقم الهاتف يُسأل الكاشير هل وصلت الفاتورة إلى ${amount}. اكتب ٠ لتختم أي طلب.`)}</p>
    </>
  );
}

const choice = "flex min-h-14 items-start gap-3 border-b py-3 text-sm";

function Words({ locale, program, save }: Page) {
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const [mode, setMode] = useState(program.lineMode);
  useEffect(() => { setMode(program.lineMode); }, [program.lineMode]);
  const [english, setEnglish] = useState(program.lineEn);
  const [arabic, setArabic] = useState(program.lineAr);
  // Which box was left, so an untouched one is not red yet.
  const [left, setLeft] = useState({ en: false, ar: false });
  const own = () => { if (english.trim() && arabic.trim()) save({ lineMode: "custom", lineEn: english.trim(), lineAr: arabic.trim() }); };
  const latest = useRef(() => {});
  latest.current = () => { if (mode === "custom" && (english.trim() !== program.lineEn || arabic.trim() !== program.lineAr)) own(); };
  useEffect(() => () => latest.current(), []);
  const pick = (next: Program["lineMode"]) => {
    setMode(next);
    if (next !== "custom") save({ lineMode: next });
    else own();
  };
  const line = programLine(program);
  return (
    <>
      <fieldset>
        <legend className="pb-2 text-sm text-muted-foreground">{tr("Customers read this under the number box at checkout, when stamps are on.", "يقرأه العميل تحت خانة الرقم عند الطلب، عندما تكون الأختام مفعّلة.")}</legend>
        {(["default", "custom", "off"] as const).map((value) => (
          <label key={value} className={choice}>
            <input type="radio" name="loyalty-line" className="mt-0.5 size-5 shrink-0 accent-primary" checked={mode === value} onChange={() => pick(value)} />
            <span className="font-medium">{value === "default" ? tr("From my program", "من برنامجي") : value === "custom" ? tr("My own text", "نص من عندي") : tr("No line", "بدون سطر")}
              {value === "default" && <span className="block font-normal text-muted-foreground">{tr(line.en, line.ar)}</span>}</span>
          </label>
        ))}
      </fieldset>
      {mode === "custom" && (
        <div className="grid gap-4">
          <label className={label}>{tr("Line (English)", "السطر (بالإنجليزية)")}
            <Input dir="ltr" className="h-12 rtl:text-right" value={english} maxLength={80} aria-invalid={(left.en && !english.trim()) || undefined} onChange={(event) => setEnglish(event.target.value)} onBlur={() => { setLeft((now) => ({ ...now, en: true })); own(); }} />
            {wrong(left.en && !english.trim(), tr("Write the line.", "اكتب السطر."))}
          </label>
          <label className={label}>{tr("Line (Arabic)", "السطر (بالعربية)")}
            <Input dir="rtl" className="h-12" value={arabic} maxLength={80} aria-invalid={(left.ar && !arabic.trim()) || undefined} onChange={(event) => setArabic(event.target.value)} onBlur={() => { setLeft((now) => ({ ...now, ar: true })); own(); }} />
            {wrong(left.ar && !arabic.trim(), tr("Write the line.", "اكتب السطر."))}
          </label>
          {(!english.trim() || !arabic.trim()) && <p className="text-sm text-muted-foreground">{tr("Write both languages to save.", "اكتب اللغتين ليتم الحفظ.")}</p>}
        </div>
      )}
    </>
  );
}

function Group({ locale, program, state, save }: Page) {
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return (
    <fieldset data-help="loyalty.group" data-help-state={state}>
      <legend className="pb-2 text-sm text-muted-foreground">{tr("Friends at one table send their items to one phone, which places one order.", "الأصحاب على طاولة واحدة يرسلون طلباتهم إلى هاتف واحد يرسل طلبًا واحدًا.")}</legend>
      {(["owner", "members"] as const).map((value) => (
        <label key={value} className={choice}>
          <input type="radio" name="loyalty-group" className="mt-0.5 size-5 shrink-0 accent-primary" checked={(program.groupStamps ?? "owner") === value} onChange={() => save({ groupStamps: value })} />
          <span><span className="font-medium">{value === "owner" ? tr("One stamp, for who sends it", "ختم واحد لمن يرسل الطلب") : tr("A stamp for each friend", "ختم لكل صاحب")}</span>
            {value === "members" && <span className="block text-muted-foreground">{tr("Each friend who adds their number gets a stamp when you confirm the order.", "كل صاحب يضيف رقمه يحصل على ختم عند تأكيد الطلب.")}</span>}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Limits({ locale, program, state, save }: Page) {
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const number = (key: "cashierDailyCap" | "undoMinutes") => (text: string) => {
    const value = wholeIn(text, limits[key]);
    if (value === null) return false;
    save({ [key]: value });
    return true;
  };
  const cap = useBox(String(program.cashierDailyCap), number("cashierDailyCap"));
  const undo = useBox(String(program.undoMinutes), number("undoMinutes"));
  const row = (id: string, name: string, unit: string, box: typeof cap, problem: string, help: string, mark?: { help: "loyalty.cap" }) => (
    <div className={label}><label htmlFor={id}>{name}</label>
      <div className="flex items-center gap-2">
        <Input id={id} data-help={mark?.help} data-help-state={mark ? state : undefined} className="h-12 w-28" type="text" inputMode="numeric" dir="ltr" value={box.text} aria-invalid={box.bad || undefined}
          onChange={(event) => box.type(plainBox(event.target))} onBlur={box.done} onKeyDown={box.keys} />
        <span className="font-normal text-muted-foreground">{unit}</span>
      </div>
      <span className="font-normal text-muted-foreground">{help}</span>
      {wrong(box.bad, problem)}
    </div>
  );
  return (
    <>
      {row("loyalty-cap", tr("Most stamps one cashier can give a day", "أقصى أختام لكاشير في اليوم"), tr("stamps a day", "ختم في اليوم"), cap, tr("Use 1 to 9999.", "من ١ إلى ٩٩٩٩."),
        tr("Then their screen stops giving stamps until tomorrow. It limits mistakes and misuse.", "بعدها تتوقف شاشته عن الختم حتى الغد، للحد من الأخطاء وسوء الاستخدام."), { help: "loyalty.cap" })}
      {row("loyalty-undo", tr("Time to undo a stamp", "مدة إلغاء الختم"), tr("minutes", arMinuteWord(Number(undo.text))), undo, tr("Use 1 to 120 minutes.", "من ١ إلى ١٢٠ دقيقة."),
        tr("A cashier can take back a wrong stamp for this long. After that only you can fix the card.", "يمكن للكاشير إلغاء الختم الخاطئ خلال هذه المدة. بعدها أنت فقط من يصحح البطاقة."))}
    </>
  );
}

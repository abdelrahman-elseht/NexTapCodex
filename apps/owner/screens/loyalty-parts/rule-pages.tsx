// Owns the pages a stamp card line opens: what is free, and one page for each rule, with the same choices as before. A typed
// value saves when its box is left (or the page is closed); a wrong one turns its own box red with the reason and is not
// saved (L-6).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { arCount } from "@/apps/shared/plural";
import { plainBox } from "../../number-text";
import type { Program } from "../counter/counter-api";
import { minorFromTyped, typedFromMinor } from "../loyalty-minimum";
import { StampRow, SubHead, type LoyaltyView } from "./bits";
import { gapFactor, gapLimits, gapShown, inSentence, limits, programLine, stampsWords, wholeIn, type GapUnit } from "./rules";
import type { SaveState } from "./use-program-save";

type Page = { locale: "en" | "ar"; program: Program; state: SaveState; save: (patch: Partial<Program>) => void; back: () => void };

export function RulePage({ view, ...page }: Page & { view: Exclude<LoyaltyView, "move"> }) {
  const tr = (en: string, ar: string) => (page.locale === "ar" ? ar : en);
  const [title, Body] = {
    free: [tr("What is free?", "ما الهدية؟"), FreeItem], wait: [tr("Time between two stamps", "الوقت بين ختمين"), Wait],
    minimum: [tr("Smallest order for a stamp", "أقل طلب يأخذ ختمًا"), Minimum], words: [tr("Words under the phone box", "الكلام تحت خانة الرقم"), Words],
    group: [tr("Friends ordering together", "طلب الأصحاب معًا"), Group], limits: [tr("Cashier limits", "حدود الكاشير"), Limits],
  }[view] as [string, (props: Page) => ReactNode];
  return (
    <div className="nx-open grid content-start gap-4" data-testid="loyalty-rule">
      <SubHead ar={page.locale === "ar"} title={title} onBack={page.back} />
      <Body {...page} />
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

function FreeItem({ locale, program, state, save }: Page) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [low, high] = limits.stampsNeeded;
  const [opened] = useState(program.stampsNeeded);
  // Presses in a row are one save.
  const [count, setCount] = useState(program.stampsNeeded);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout> | null; value: number }>({ timer: null, value: program.stampsNeeded });
  const flush = () => {
    if (!pending.current.timer) return;
    clearTimeout(pending.current.timer); pending.current.timer = null;
    save({ stampsNeeded: pending.current.value });
  };
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => () => latest.current(), []);
  useEffect(() => { if (!pending.current.timer) setCount(program.stampsNeeded); }, [program.stampsNeeded]);
  const step = (by: number) => {
    const next = Math.min(high, Math.max(low, count + by));
    if (next === count) return;
    setCount(next);
    if (pending.current.timer) clearTimeout(pending.current.timer);
    pending.current = { value: next, timer: setTimeout(() => latest.current(), 700) };
  };
  const name = (key: "rewardEn" | "rewardAr") => (text: string) => {
    if (!text.trim()) return false;
    save({ [key]: text.trim() });
    return true;
  };
  const en = useBox(program.rewardEn, name("rewardEn"));
  const arabic = useBox(program.rewardAr, name("rewardAr"));
  const reward = (ar ? arabic.text : en.text).trim();
  return (
    <>
      <div className="grid justify-items-center gap-3 rounded-2xl bg-muted p-4">
        <StampRow filled={Math.min(5, count - 1)} needed={count} center />
        <p className="text-center text-sm font-semibold">{stampsWords(count, ar)} = {ar ? reward : inSentence(reward)}</p>
      </div>
      <div className="grid gap-1">
        <p className="text-sm font-semibold">{tr("Stamps needed", "عدد الأختام المطلوبة")}</p>
        <div className="flex items-center justify-between rounded-xl border p-1" data-help="loyalty.stamps" data-help-state={state}>
          <Button type="button" variant="secondary" size="touch-icon" aria-label={tr("One stamp fewer", "ختم أقل")} disabled={count <= low} onClick={() => step(-1)}><Minus aria-hidden="true" /></Button>
          <span aria-live="polite" className="text-xl font-semibold">{count}</span>
          <Button type="button" variant="secondary" size="touch-icon" aria-label={tr("One stamp more", "ختم أكثر")} disabled={count >= high} onClick={() => step(1)}><Plus aria-hidden="true" /></Button>
        </div>
      </div>
      <div className="grid gap-4" data-help="loyalty.reward" data-help-state={state}>
        <label className={label}>{tr("Name in English", "الاسم بالإنجليزية")}
          <Input dir="ltr" className="h-12 rtl:text-right" value={en.text} maxLength={60} aria-invalid={en.bad || undefined} onChange={(event) => en.type(event.target.value)} onBlur={en.done} onKeyDown={en.keys} />
          {wrong(en.bad, tr("Write the free item.", "اكتب الهدية."))}
        </label>
        <label className={label}>{tr("Name in Arabic", "الاسم بالعربية")}
          <Input dir="rtl" className="h-12" value={arabic.text} maxLength={60} aria-invalid={arabic.bad || undefined} onChange={(event) => arabic.type(event.target.value)} onBlur={arabic.done} onKeyDown={arabic.keys} />
          {wrong(arabic.bad, tr("Write the free item.", "اكتب الهدية."))}
        </label>
      </div>
      {count < opened && <p className={note}>{tr(`Customers keep their stamps. Anyone who already has ${count} or more gets the free item on their next stamp.`,
        `يحتفظ العملاء بأختامهم. من لديه ${arCount(count, ["ختم واحد", "ختمان", "أختام", "ختمًا"])} أو أكثر يحصل على الهدية مع ختمه التالي.`)}</p>}
      {count > opened && <p className={note}>{tr("Customers keep the free items they already earned. Only new stamps count toward the new number.",
        "يحتفظ العملاء بالهدايا التي كسبوها بالفعل. الأختام الجديدة فقط تُحسب للعدد الجديد.")}</p>}
    </>
  );
}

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
            {value === "members" && <span className="block text-muted-foreground">{tr("Each friend who adds their number gets a stamp.", "كل صاحب يضيف رقمه يحصل على ختم.")}</span>}</span>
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
      {row("loyalty-undo", tr("Time to undo a stamp", "مدة إلغاء الختم"), tr("minutes", "دقيقة"), undo, tr("Use 1 to 120 minutes.", "من ١ إلى ١٢٠ دقيقة."),
        tr("A cashier can take back a wrong stamp for this long. After that only you can fix the card.", "يمكن للكاشير إلغاء الختم الخاطئ خلال هذه المدة. بعدها أنت فقط من يصحح البطاقة."))}
    </>
  );
}

// Owns the owner's "Loyalty stamps" screen: the program (on/off, stamps per free item, wording, minutes between stamps,
// a cashier's daily cap), cashiers and their PINs, turning cashier mode on for this phone or off for another, the daily
// view, removing a guest's card on request, and (below tier 4, when over the plan) the "Choose what to keep" card
// (../keep-within-plan.tsx). Requests go to routes/owner-loyalty.ts; rules live in the Worker.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { ownerGet, ownerPath, ownerPost, ownerPut, ownerRequest, OwnerConflictError } from "../api";
import { setCounterPhone } from "../counter-mode";
import { asError, PageHeader, pathFor, textLink } from "../ui";
import type { ContextProps } from "../types";
import { FeatureGateView, lockedTier, usePlanFeatures, type PlanFeatureState } from "../plan-features";
import { pageLoyalty } from "@/workers/phase1-foundation/src/domain/loyalty-page-line";
import { typedDigits, type Program } from "./counter/counter-api";
import { KeepWithinPlan } from "../keep-within-plan";
import { useTakesTableOrders } from "../table-orders";
import { minorFromTyped, typedFromMinor } from "./loyalty-minimum";
import { readWhole } from "../number-text";
import { arCount, enCount } from "@/apps/shared/plural";

/** tables: a waiter's tables ("1-5,8"); null for a cashier who takes every table. */
type Cashier = { id: string; name: string; role: "cashier" | "manager"; active: boolean; lockedUntil: string | null; tables?: string | null };
type Phone = { id: string; label: string | null; cashierName: string | null; createdAt: string };
type Settings = { program: Program; cashiers: Cashier[]; phones: Phone[] };
// stampDates: the latest stamps' times (older ones have no date); rewardDates: free items in the last 90 days, newest first.
type GuestCard = { stamps: number; rewardsReady: number; stampsNeeded: number; firstName: string | null; last3: string; stampDates?: string[]; lastStampBy?: string | null; rewardDates?: string[] };
// flags: a cashier who gave the same card more than 5 stamps in 7 days.
type Summary = { days: Array<{ day: string; stamps: number; rewards: number; undone: number }>; cashiers: Array<{ name: string; stamps: number; rewards: number; undone: number }>; cards: number;
  flags?: Array<{ day: string; name: string; stamps: number; last3: string; firstName: string | null }> };

const codes: Record<string, [string, string]> = {
  cashier_name_taken: ["Another cashier has this name.", "يوجد كاشير آخر بهذا الاسم."],
  cashier_pin_taken: ["Another cashier uses this PIN. Pick a different one.", "كاشير آخر يستخدم هذا الرقم السري. اختر رقمًا آخر."],
  manager_pin_required: ["Add a manager first: only a manager's PIN can take a phone out of cashier mode.", "أضف مديرًا أولًا: رقم المدير السري فقط يُخرج الهاتف من وضع الكاشير."],
  too_many_cashiers: ["You can have up to 50 cashiers.", "الحد الأقصى ٥٠ كاشير."],
  too_many_counter_phones: ["Up to 20 phones can be in cashier mode.", "الحد الأقصى ٢٠ هاتفًا في وضع الكاشير."],
  one_per_role_below_tier_4: ["Your plan has one cashier and one manager. Turn one off to add another; more staff come with tier 4.",
    "باقتك فيها كاشير واحد ومدير واحد. أوقف أحدهما لإضافة غيره؛ عدد أكبر من الموظفين متوفر في الباقة ٤."],
  one_phone_below_tier_4: ["Your plan has one cashier phone. Turn the other one off below to use this phone; more phones come with tier 4.",
    "باقتك فيها هاتف كاشير واحد. أوقف الهاتف الآخر بالأسفل لاستخدام هذا الهاتف؛ هواتف أكثر متوفرة في الباقة ٤."],
  feature_not_entitled: ["Waiter tables come with tier 4.", "طاولات الويتر متوفرة في الباقة ٤."],
  loyalty_not_configured: ["Loyalty stamps are not set up on the server yet.", "أختام الولاء غير مُعدّة على الخادم بعد."],
  invalid_phone: ["Check the phone number.", "راجع رقم الهاتف."],
  card_not_found: ["No card for this number.", "لا توجد بطاقة لهذا الرقم."],
  invalid_stamps: ["Choose a stamp count within the allowed range.", "اختر عدد أختام ضمن النطاق المسموح."],
  owner_only: ["You don't have access to change this. Ask the business owner.", "ليست لديك صلاحية لهذا التغيير. اطلبها من مالك النشاط."],
};
// A refused form says what is wrong with that form, never another card's rule.
const invalidBy: Record<Spot, [string, string]> = {
  top: ["Check the values and try again.", "راجع القيم وحاول مرة أخرى."],
  program: ["Check the program values and try again.", "راجع قيم البرنامج وحاول مرة أخرى."],
  cashiers: ["Check the name and PIN: the PIN is 4 to 6 digits.", "راجع الاسم والرقم السري: من ٤ إلى ٦ أرقام."],
  phones: ["Check the phone name.", "راجع اسم الهاتف."],
  guest: ["Check the phone number.", "راجع رقم الهاتف."],
  fix: ["Check the phone number.", "راجع رقم الهاتف."],
};
type Spot = "top" | "program" | "cashiers" | "phones" | "guest" | "fix";
/** A stamp's or free item's date in the phone's own language, such as "12 Dec". */
const shortDay = (at: string) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function say(error: unknown, ar: boolean, at: Spot): string {
  const code = error instanceof OwnerConflictError ? error.code : (error as { code?: string } | null)?.code ?? "";
  const pair = code === "invalid_request" ? invalidBy[at] : codes[code];
  return pair ? pair[ar ? 1 : 0] : asError(error).message;
}

type NumberKey = "stampsNeeded" | "cooldownMinutes" | "cashierDailyCap" | "undoMinutes";
// Same bounds as the Worker (routes/owner-loyalty.ts, migration 0036). The owner sets all of these (owner rule, Dec 13).
const limits: Record<NumberKey, [number, number]> = { stampsNeeded: [2, 20], cooldownMinutes: [0, 43200], cashierDailyCap: [1, 9999], undoMinutes: [1, 120] };
/** The gap between stamps can be typed in minutes, hours or days; the Worker always gets minutes (0 to 43200, 30 days). */
export type GapUnit = "min" | "h" | "d";
const gapFactor: Record<GapUnit, number> = { min: 1, h: 60, d: 1440 };
export const gapLimits = (unit: GapUnit): [number, number] => (unit === "d" ? [0, 30] : unit === "h" ? [0, 720] : limits.cooldownMinutes);
/** How a saved gap first shows: whole days as days, whole hours as hours, anything else as minutes. */
export const gapShown = (minutes: number): { unit: GapUnit; text: string } =>
  minutes >= 1440 && minutes % 1440 === 0 ? { unit: "d", text: String(minutes / 1440) }
    : minutes >= 60 && minutes % 60 === 0 ? { unit: "h", text: String(minutes / 60) } : { unit: "min", text: String(minutes) };
/** Whole number in range from what was typed (Arabic digits too), or null. "01" reads as 1. */
export function wholeIn(raw: string, [min, max]: [number, number]): number | null {
  const value = readWhole(raw);
  return typeof value === "number" && value >= min && value <= max ? value : null;
}
export const pinOk = (raw: string) => /^\d{4,6}$/.test(typedDigits(raw).trim());

/** Which part of this screen a plan gets: tier 4 the whole screen with staff extras; tier 3 only the cashier part (one
 *  cashier, one manager, cashier mode, no tables; owner, Dec 16); below it the loyalty lock. A plan still loading
 *  (undefined) or not read (null) gets the whole screen's gate, as before: the Worker still refuses what the tier lacks. */
export function loyaltyScreen(plan: PlanFeatureState | null | undefined): { cashierOnly: boolean; extras: boolean } {
  const cashierOnly = plan !== undefined && lockedTier(plan, "loyalty") !== null && lockedTier(plan, "cashierRing") === null;
  return { cashierOnly, extras: !cashierOnly && lockedTier(plan, "staffExtras") === null };
}

export default function LoyaltySettings(props: ContextProps) {
  const plan = usePlanFeatures(props.businessId);
  const screen = loyaltyScreen(plan);
  if (screen.cashierOnly) return <LoyaltyEditor {...props} {...screen} />;
  return <FeatureGateView plan={plan} feature="loyalty" locale={props.locale} page="owner-loyalty"
    title={props.locale === "ar" ? "أختام الولاء" : "Loyalty stamps"}><LoyaltyEditor {...props} {...screen} /></FeatureGateView>;
}

/** cashierOnly: tier 3 (cashiers and cashier mode only); extras: tier 4 staff extras (waiter tables, more staff and phones). */
function LoyaltyEditor({ businessId, pageId, locale, cashierOnly, extras }: ContextProps & { cashierOnly: boolean; extras: boolean }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [program, setProgram] = useState<Program | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [notice, setNotice] = useState<{ at: Spot; text: ReactNode } | null>(null);
  const [error, setErrorAt] = useState<{ at: Spot; text: string } | null>(null);
  const [draft, setDraft] = useState<Record<NumberKey, string>>({ stampsNeeded: "", cooldownMinutes: "", cashierDailyCap: "", undoMinutes: "" });
  const [bad, setBad] = useState<Partial<Record<NumberKey | "rewardEn" | "rewardAr" | "lineEn" | "lineAr" | "minOrder", true | undefined>>>({});
  // the loyalty minimum as typed, in the page's money ("" or 0 is off)
  const [minDraft, setMinDraft] = useState("");
  const [busy, setBusy] = useState(false);
  // For the lessons: what "Save program" and the cashier "Add" button last did.
  const [helpState, setHelpState] = useState({ save: "idle", add: "idle", active: "idle", pin: "idle", tables: "idle", counter: "idle", phone: "idle", fix: "idle", remove: "idle" });
  const [gapUnit, setGapUnit] = useState<GapUnit>("min");
  // the only active manager, while "Turn off" on them waits for a yes
  const [confirmOff, setConfirmOff] = useState<string | null>(null);
  const [newCashier, setNewCashier] = useState({ name: "", role: "cashier" as Cashier["role"], pin: "", tables: "" });
  const [tablesFor, setTablesFor] = useState<{ id: string; tables: string } | null>(null);
  const [pinFor, setPinFor] = useState<{ id: string; pin: string } | null>(null);
  const [phoneLabel, setPhoneLabel] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [fixPhone, setFixPhone] = useState("");
  const [fixCard, setFixCard] = useState<GuestCard | null>(null);
  const [fixStamps, setFixStamps] = useState(0);
  const [confirmFix, setConfirmFix] = useState(false);
  // Waiter tables only on a page with on-site orders; elsewhere every staff member is a cashier for every order.
  const takesTableOrders = useTakesTableOrders(businessId, pageId);
  const waiterTables = extras && takesTableOrders === true;
  // Fewer stamps needed than saved: what happens to cards already past the new count (owner, Dec 13: free item by default).

  const load = async () => {
    try {
      const [loaded, daily] = await Promise.all([ownerGet<Settings>(businessId, pageId, "/loyalty/settings"),
        cashierOnly ? Promise.resolve(null) : ownerGet<Summary>(businessId, pageId, "/loyalty/summary?days=14")]);
      setSettings(loaded); setProgram(loaded.program); setSummary(daily);
      const gap = gapShown(loaded.program.cooldownMinutes);
      setGapUnit(gap.unit);
      setDraft({ stampsNeeded: String(loaded.program.stampsNeeded), cooldownMinutes: gap.text, cashierDailyCap: String(loaded.program.cashierDailyCap),
        undoMinutes: String(loaded.program.undoMinutes) });
      setMinDraft(loaded.program.minOrderMinor ? typedFromMinor(loaded.program.minOrderMinor) : "");
    } catch (caught) { setErrorAt({ at: "top", text: say(caught, ar, "top") }); }
  };
  useEffect(() => { void load(); }, [businessId, pageId]);

  const act = async (work: () => Promise<unknown>, done: ReactNode, at: Spot) => {
    setBusy(true); setErrorAt(null); setNotice(null);
    try { await work(); setNotice({ at, text: done }); await load(); return true; } catch (caught) { setErrorAt({ at, text: say(caught, ar, at) }); return false; } finally { setBusy(false); }
  };
  // Each card shows its own result under it, so the owner sees it next to the button they pressed.
  const errorAt = (at: Spot) => (error?.at === at ? <p role="alert" className="text-sm text-destructive">{error.text}</p>
    : notice?.at === at ? <p role="status" className="text-sm">{notice.text}</p> : null);
  const field = "grid gap-1 text-sm";
  if (!settings || !program) {
    return <div data-testid="owner-main" data-page="owner-loyalty"><PageHeader title={cashierOnly ? tr("Cashier phone", "هاتف الكاشير") : tr("Loyalty stamps", "أختام الولاء")} description="" />{error ? <p role="alert">{error.text}</p> : <p className="text-sm text-muted-foreground">{tr("Loading…", "جارٍ التحميل…")}</p>}</div>;
  }
  const report = (button: keyof typeof helpState, work: Promise<boolean>) => {
    setHelpState((now) => ({ ...now, [button]: "saving" }));
    return work.then((ok) => { setHelpState((now) => ({ ...now, [button]: ok ? "saved" : "failed" })); return ok; });
  };
  const typed = (key: NumberKey, value: string) => { setDraft({ ...draft, [key]: value }); setBad({ ...bad, [key]: undefined }); };
  // On leaving the box, "01" becomes "1" and Arabic digits become Western ones, so the owner sees what will be saved.
  const tidy = (key: NumberKey) => { const value = wholeIn(draft[key], [0, 99999]); if (value !== null) setDraft({ ...draft, [key]: String(value) }); };
  const saveProgram = () => {
    const next = { ...program, rewardEn: program.rewardEn.trim(), rewardAr: program.rewardAr.trim(), lineEn: program.lineEn.trim(), lineAr: program.lineAr.trim() };
    const wrong: typeof bad = {};
    for (const key of Object.keys(limits) as NumberKey[]) {
      const gap = key === "cooldownMinutes";
      const value = wholeIn(draft[key], gap ? gapLimits(gapUnit) : limits[key]);
      if (value === null) wrong[key] = true; else next[key] = gap ? value * gapFactor[gapUnit] : value;
    }
    const minOrderMinor = minorFromTyped(minDraft);
    if (minOrderMinor === null) wrong.minOrder = true; else next.minOrderMinor = minOrderMinor;
    if (!next.rewardEn) wrong.rewardEn = true;
    if (!next.rewardAr) wrong.rewardAr = true;
    if (next.lineMode === "custom") { if (!next.lineEn) wrong.lineEn = true; if (!next.lineAr) wrong.lineAr = true; }
    setBad(wrong);
    if (Object.keys(wrong).length) { void report("save", Promise.resolve(false)); setNotice(null); setErrorAt({ at: "program", text: tr("Fix the boxes marked in red above.", "صحّح الخانات المحددة بالأحمر أعلاه.") }); return; }
    // Stamping reads the saved program at once; the guest page carries what pageLoyalty gives until the next publish.
    const shown = (one: Program) => JSON.stringify(pageLoyalty({ ...one, groupStamps: one.groupStamps ?? "owner", minOrderMinor: one.minOrderMinor ?? 0 }));
    const onPage = shown(next) !== shown(settings.program);
    // Off: nothing stamps, and the Worker leaves every card as it is (domain/loyalty.ts saveProgram writes the program only).
    const done = next.enabled ? tr("Saved. Stamping uses it now.", "تم الحفظ. الختم يعمل به من الآن.")
      : tr("Saved. Stamps are off now. Customers keep the stamps they have.", "تم الحفظ. الأختام متوقفة الآن، ويحتفظ العملاء بأختامهم.");
    const saved = !onPage ? (next.enabled ? tr("Saved. It works now.", "تم الحفظ. يعمل من الآن.") : done)
      : <>{`${done} ${tr("Your page changes when you publish.", "صفحتك تتغير بعد النشر.")}`}
        <span className="block"><Link to={pathFor(businessId, pageId, "pages")} className={`${textLink} underline underline-offset-4`}>{tr("Go to Your page", "اذهب إلى صفحتك")}</Link></span></>;
    void report("save", act(() => ownerPut(businessId, pageId, "/loyalty/settings", next), saved, "program"));
  };
  const hint = (show: boolean | undefined, en: string, arabic: string) => (show ? <span className="text-xs text-destructive">{tr(en, arabic)}</span> : null);
  // Every number the owner sets shows its unit next to the box and one plain line on what it does (owner, Dec 13).
  const numberBox = (key: NumberKey, label: [string, string], rule: [string, string], unit: ReactNode, help: [string, string], lessonMark?: string) => (
    <div className={field}><label htmlFor={`loyalty-${key}`}>{tr(label[0], label[1])}</label>
      <div className="flex items-center gap-2">
        <Input id={`loyalty-${key}`} data-help={lessonMark} className="w-24" type="text" inputMode="numeric" dir="ltr" value={draft[key]} aria-invalid={bad[key] ? true : undefined}
          aria-describedby={`loyalty-${key}-help`} onChange={(event) => typed(key, event.target.value)} onBlur={() => tidy(key)} />
        {unit}</div>
      <span id={`loyalty-${key}-help`} className="text-xs text-muted-foreground">{tr(help[0], help[1])}</span>
      {hint(bad[key], rule[0], rule[1])}</div>
  );
  // For the lessons: whether the box is ticked, so they skip what is already done.
  const stampsMark = { help: "loyalty.stamps" }, waitMark = { help: "loyalty.wait" }, capMark = { help: "loyalty.cap" };
  const tickMark = program.enabled ? { help: "loyalty.is-on" } : { help: "loyalty.is-off" };
  const managerMark = settings.cashiers.some((cashier) => cashier.active && cashier.role === "manager") ? {} : { help: "loyalty.no-manager" };
  const staffMark = settings.cashiers.length > 0 ? {} : { help: "loyalty.no-staff" };
  const phonesMark = settings.phones.length > 0 ? {} : { help: "loyalty.no-phones" };
  const onlyManager = (cashier: Cashier) => cashier.active && cashier.role === "manager"
    && settings.cashiers.filter((one) => one.active && one.role === "manager").length === 1;
  const turnOnOff = (cashier: Cashier) => { setConfirmOff(null); void report("active", act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(cashier.id)}`),
    { method: "PATCH", body: JSON.stringify({ active: !cashier.active }) }), cashier.active ? tr("Cashier turned off.", "تم إيقاف الكاشير.") : tr("Cashier turned on.", "تم تشغيل الكاشير."), "cashiers")); };
  const unitText = (en: string, arabic: string) => <span className="text-muted-foreground">{tr(en, arabic)}</span>;
  // Switching units converts the typed number when it converts to a whole number; otherwise the box is cleared.
  const switchGap = (unit: GapUnit) => {
    if (unit === gapUnit) return;
    const value = wholeIn(draft.cooldownMinutes, [0, 99999]);
    const minutes = value === null ? null : value * gapFactor[gapUnit];
    const text = minutes === null || minutes % gapFactor[unit] !== 0 ? "" : String(minutes / gapFactor[unit]);
    setGapUnit(unit); setDraft({ ...draft, cooldownMinutes: text }); setBad({ ...bad, cooldownMinutes: undefined });
  };
  const gapPicker = (
    <select aria-label={tr("Unit", "الوحدة")} className="h-9 rounded-md border bg-background px-2 text-sm" value={gapUnit} onChange={(event) => switchGap(event.target.value as GapUnit)}>
      <option value="min">{tr("minutes", "دقائق")}</option><option value="h">{tr("hours", "ساعات")}</option><option value="d">{tr("days", "أيام")}</option>
    </select>
  );
  // the program's own line: the saved stamp count and the free item as typed in the boxes
  const defaultLine = pageLoyalty({ ...program, groupStamps: program.groupStamps ?? "owner", minOrderMinor: program.minOrderMinor ?? 0, enabled: true, lineMode: "default" })!.line!;
  const newPinBad =newCashier.pin.length > 0 && !pinOk(newCashier.pin);
  return (
    <div data-testid="owner-main" data-page="owner-loyalty" className="grid gap-5">
      <PageHeader title={cashierOnly ? tr("Cashier phone", "هاتف الكاشير") : tr("Loyalty stamps", "أختام الولاء")} help={{ topic: "cashiers", locale }}
        description={cashierOnly ? tr("One counter phone where your cashier signs in with a PIN and gets the order alerts, apart from your own account. Loyalty stamps come with tier 4.",
          "هاتف واحد على الكاونتر يسجّل فيه الكاشير برقم سري ويستلم تنبيهات الطلبات، بعيدًا عن حسابك. أختام الولاء متوفرة في الباقة ٤.") : tr("Guests collect stamps by phone number at the counter. No SMS is sent; only the last 3 digits are shown to cashiers.",
          "يجمع العملاء الأختام برقم الهاتف عند الكاشير. لا تُرسل رسائل؛ يرى الكاشير آخر ٣ أرقام فقط.")} />
      {errorAt("top")}
      {!extras && <KeepWithinPlan businessId={businessId} pageId={pageId} locale={locale} onDone={() => void load()} />}

      {!cashierOnly && <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Program", "البرنامج")} data-help="loyalty.program">
        <h2 className="font-semibold">{tr("Program", "البرنامج")}</h2>
        <label data-help="loyalty.on" className="flex items-center gap-2 text-sm"><input type="checkbox" data-help={tickMark.help} checked={program.enabled} onChange={(event) => setProgram({ ...program, enabled: event.target.checked })} />{tr("Stamps are on", "الأختام مفعّلة")}</label>
        {/* The box is only a choice until "Save program" is pressed; cashiers follow the saved value (e2e Dec 15: ticked, never saved, counter got loyalty_off). */}
        {program.enabled !== settings.program.enabled && <p role="status" className="text-sm text-destructive">{program.enabled
          ? tr("Not on yet. Press \"Save program\" below to turn stamps on for cashiers.", "لم تُفعّل بعد. اضغط \"حفظ البرنامج\" بالأسفل لتفعيل الأختام للكاشير.")
          : tr("Still on. Press \"Save program\" below to turn stamps off.", "ما زالت مفعّلة. اضغط \"حفظ البرنامج\" بالأسفل لإيقافها.")}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>{numberBox("stampsNeeded", ["Stamps for one free item", "أختام لكل هدية"], ["Use 2 to 20 stamps.", "من ٢ إلى ٢٠ ختمًا."], unitText("stamps", "ختم"),
            ["A guest gets the free item after collecting this many stamps.", "يحصل العميل على الهدية بعد جمع هذا العدد من الأختام."], stampsMark.help)}</div>
          {numberBox("cooldownMinutes", ["Wait between stamps on one card", "المدة بين ختمين لنفس البطاقة"],
            gapUnit === "d" ? ["Use 0 to 30 days.", "من ٠ إلى ٣٠ يومًا."] : gapUnit === "h" ? ["Use 0 to 720 hours (30 days).", "من ٠ إلى ٧٢٠ ساعة (٣٠ يومًا)."]
              : ["Use 0 to 43200 minutes (30 days).", "من ٠ إلى ٤٣٢٠٠ دقيقة (٣٠ يومًا)."], gapPicker,
            ["After a stamp, the same card can't get another one until this time passes. This stops double stamps for one visit. 0 means no wait.",
              "بعد الختم لا تأخذ نفس البطاقة ختمًا آخر حتى تمر هذه المدة، حتى لا يُختم الزيارة مرتين. ٠ تعني بلا انتظار."], waitMark.help)}
          <div data-help="loyalty.reward" className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
          <label className={field}>{tr("Free item (English)", "الهدية (بالإنجليزية)")}<Input value={program.rewardEn} maxLength={60} aria-invalid={bad.rewardEn ? true : undefined} onChange={(event) => { setProgram({ ...program, rewardEn: event.target.value }); setBad({ ...bad, rewardEn: undefined }); }} />
            {hint(bad.rewardEn, "Write the free item.", "اكتب الهدية.")}</label>
          <label className={field}>{tr("Free item (Arabic)", "الهدية (بالعربية)")}<Input value={program.rewardAr} maxLength={60} dir="rtl" aria-invalid={bad.rewardAr ? true : undefined} onChange={(event) => { setProgram({ ...program, rewardAr: event.target.value }); setBad({ ...bad, rewardAr: undefined }); }} />
            {hint(bad.rewardAr, "Write the free item.", "اكتب الهدية.")}</label>
          </div>
          {numberBox("cashierDailyCap", ["Most stamps one cashier can give a day", "أقصى أختام لكاشير في اليوم"], ["Use 1 to 9999.", "من ١ إلى ٩٩٩٩."], unitText("stamps a day", "ختم في اليوم"),
            ["Once a cashier gives this many stamps in one day, their screen stops giving more until tomorrow. It limits mistakes and misuse.",
              "عندما يعطي الكاشير هذا العدد من الأختام في يوم واحد تتوقف شاشته عن الختم حتى الغد، للحد من الأخطاء وسوء الاستخدام."], capMark.help)}
          {numberBox("undoMinutes", ["Time to undo a stamp", "مدة إلغاء الختم"], ["Use 1 to 120 minutes.", "من ١ إلى ١٢٠ دقيقة."], unitText("minutes", "دقيقة"),
            ["A cashier can take back a wrong stamp for this long after giving it. After that only you can fix the card.",
              "يمكن للكاشير إلغاء الختم الخاطئ خلال هذه المدة بعد إعطائه. بعدها أنت فقط من يصحح البطاقة."])}
          <div className={field}><label htmlFor="loyalty-min-order">{tr("Minimum order for a stamp", "الحد الأدنى للطلب لإعطاء ختم")}</label>
            <div className="flex items-center gap-2">
              <Input id="loyalty-min-order" data-help="loyalty.minimum" className="w-28" type="text" inputMode="decimal" dir="ltr" value={minDraft} placeholder="0" aria-invalid={bad.minOrder ? true : undefined}
                aria-describedby="loyalty-min-order-help" onChange={(event) => { setMinDraft(event.target.value); setBad({ ...bad, minOrder: undefined }); }} />
              {unitText("in your page's money", "بعملة صفحتك")}</div>
            <span id="loyalty-min-order-help" className="text-xs text-muted-foreground">{tr(
              "Orders under this amount get no stamp. Leave it empty or 0 for every order. An order from your page is checked on its total without delivery; for a stamp by phone number, the cashier confirms the bill reached it.",
              "الطلبات الأقل من هذا المبلغ لا تأخذ ختمًا. اتركه فارغًا أو ٠ لكل الطلبات. الطلب من صفحتك يُحسب على إجماليه بدون التوصيل، وفي الختم برقم الهاتف يؤكد الكاشير أن الفاتورة وصلت له.")}</span>
            {hint(bad.minOrder, "Write an amount, such as 150 or 150.50.", "اكتب مبلغًا، مثل ١٥٠ أو ١٥٠٫٥٠.")}</div>
        </div>
        {(() => { const typedNeeded = wholeIn(draft.stampsNeeded, limits.stampsNeeded); return typedNeeded !== null && typedNeeded < program.stampsNeeded ? (
          <p className="text-sm text-muted-foreground">{tr(`Guests keep their stamps. Anyone who already has ${typedNeeded} or more gets the free item at their next stamp.`,
            `يحتفظ العملاء بأختامهم. من لديه ${arCount(typedNeeded, ["ختم واحد", "ختمان", "أختام", "ختمًا"])} أو أكثر يحصل على الهدية مع ختمه التالي.`)}</p>) : typedNeeded !== null && typedNeeded > program.stampsNeeded ? (
          <p className="text-sm text-muted-foreground">{tr("Guests keep the free items they already earned. Only new stamps count toward the new number.",
            "يحتفظ العملاء بالهدايا التي كسبوها بالفعل. الأختام الجديدة فقط تُحسب للعدد الجديد.")}</p>) : null; })()}
        <fieldset className="grid gap-2 text-sm">
          <legend className="font-medium">{tr("Line under the guest's number at checkout", "السطر تحت رقم العميل عند الطلب")}</legend>
          <p className="text-muted-foreground">{tr("The number box shows when stamps are on. Under this line, guests always read: We only use your number for this order and your stamps.",
            "يظهر مربع الرقم عند تفعيل الأختام. تحت هذا السطر يقرأ العميل دائمًا: نستخدم رقمك لهذا الطلب وأختامك فقط.")}</p>
          {(["default", "custom", "off"] as const).map((mode) => (
            <label key={mode} className="flex items-start gap-2">
              <input type="radio" name="loyalty-line" className="mt-1 size-4 shrink-0" checked={program.lineMode === mode} onChange={() => setProgram({ ...program, lineMode: mode })} />
              <span>{mode === "default" ? tr("From my program", "من برنامجي") : mode === "custom" ? tr("My own text", "نص من عندي") : tr("No line", "بدون سطر")}
                {mode === "default" && <span className="block text-muted-foreground">{tr(defaultLine.en, defaultLine.ar)}</span>}</span>
            </label>
          ))}
          {program.lineMode === "custom" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={field}>{tr("Line (English)", "السطر (بالإنجليزية)")}<Input value={program.lineEn} maxLength={80} aria-invalid={bad.lineEn ? true : undefined} onChange={(event) => { setProgram({ ...program, lineEn: event.target.value }); setBad({ ...bad, lineEn: undefined }); }} />
                <span className="text-xs text-muted-foreground">{program.lineEn.length}/80</span>{hint(bad.lineEn, "Write the line in English.", "اكتب السطر بالإنجليزية.")}</label>
              <label className={field}>{tr("Line (Arabic)", "السطر (بالعربية)")}<Input value={program.lineAr} maxLength={80} dir="rtl" aria-invalid={bad.lineAr ? true : undefined} onChange={(event) => { setProgram({ ...program, lineAr: event.target.value }); setBad({ ...bad, lineAr: undefined }); }} />
                <span className="text-xs text-muted-foreground">{program.lineAr.length}/80</span>{hint(bad.lineAr, "Write the line in Arabic.", "اكتب السطر بالعربية.")}</label>
            </div>
          )}
        </fieldset>
        <fieldset data-help="loyalty.group" className="grid gap-2 text-sm">
          <legend className="font-medium">{tr("Group orders", "الطلبات الجماعية")}</legend>
          <p className="text-muted-foreground">{tr("Friends at one table can send their items to one phone with a code, and that phone sends one order. Staff see one order with the table and the name of the guest who sent it.",
            "يمكن للأصدقاء على طاولة واحدة إرسال طلباتهم إلى هاتف واحد بكود، ويرسل هذا الهاتف طلبًا واحدًا. يرى الموظفون طلبًا واحدًا برقم الطاولة واسم من أرسله.")}</p>
          {(["owner", "members"] as const).map((choice) => (
            <label key={choice} className="flex items-start gap-2">
              <input type="radio" name="loyalty-group" className="mt-1 size-4 shrink-0" checked={(program.groupStamps ?? "owner") === choice} onChange={() => setProgram({ ...program, groupStamps: choice })} />
              <span>{choice === "owner" ? tr("One stamp, for the guest who sends the order", "ختم واحد لمن يرسل الطلب")
                : tr("A stamp for each guest who added their number", "ختم لكل عميل أضاف رقمه")}
                {choice === "members" && <span className="block text-muted-foreground">{tr("Staff see how many guests added a number and stamp only the ones they count at the table, never more than the items ordered. The wait between stamps and the cashier's daily limit still apply.",
                  "يرى الموظفون عدد العملاء الذين أضافوا أرقامهم ويختمون فقط لمن يرونهم على الطاولة، وليس أكثر من عدد الأصناف. المدة بين الختمين والحد اليومي للكاشير ما زالا يسريان.")}</span>}</span>
            </label>
          ))}
        </fieldset>
        {errorAt("program")}
        <Button type="button" data-help="loyalty.save" data-help-state={helpState.save} className="justify-self-start" disabled={busy} onClick={saveProgram}>{tr("Save program", "حفظ البرنامج")}</Button>
      </section>}

      <section data-help="loyalty.cashiers" data-help-report="loyalty.pin-save" data-help-state={helpState.pin} className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Cashiers", "الكاشير")}>
        <h2 className="font-semibold" data-help={staffMark.help} data-help-report="loyalty.tables-save" data-help-state={helpState.tables}>{tr("Cashiers and PINs", "الكاشير والأرقام السرية")}</h2>
        <p className="text-sm text-muted-foreground">{tr("Each cashier signs in on the counter phone with a 4 to 6 digit PIN. A manager's PIN also takes a phone out of cashier mode.",
          "كل كاشير يسجّل الدخول على هاتف الكاشير برقم سري من ٤ إلى ٦ أرقام. رقم المدير يُخرج الهاتف من وضع الكاشير أيضًا.")}</p>
        {!extras && <p className="text-sm text-muted-foreground">{tr("Your plan has one cashier, one manager and one cashier phone. More staff, waiter tables and more phones come with tier 4.",
          "باقتك فيها كاشير واحد ومدير واحد وهاتف كاشير واحد. عدد أكبر من الموظفين وطاولات الويتر وهواتف أكثر متوفرة في الباقة ٤.")}</p>}
        <ul className="grid gap-2" data-help="loyalty.staff" data-help-state={helpState.active}>
          {settings.cashiers.map((cashier) => (
            <li key={cashier.id} data-help="loyalty.cashier" data-help-item={cashier.id} className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cashier.active ? "font-medium" : "text-muted-foreground line-through"}>{cashier.name} · {cashier.role === "manager" ? tr("Manager", "مدير") : cashier.tables ? tr("Waiter", "ويتر") : tr("Cashier", "كاشير")}
                  {cashier.tables && <span className="font-normal text-muted-foreground"> · {tr("Tables", "طاولات")} <span dir="ltr">{cashier.tables}</span></span>}</span>
                <span className="flex gap-1">
                  {waiterTables && <Button type="button" size="sm" variant="outline" onClick={() => setTablesFor({ id: cashier.id, tables: cashier.tables ?? "" })}>{tr("Tables", "الطاولات")}</Button>}
                  <Button type="button" size="sm" variant="outline" onClick={() => setPinFor({ id: cashier.id, pin: "" })}>{tr("New PIN", "رقم جديد")}</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={busy || (confirmOff === cashier.id && onlyManager(cashier))} onClick={() => (onlyManager(cashier) ? setConfirmOff(cashier.id) : turnOnOff(cashier))}>
                    {cashier.active ? tr("Turn off", "إيقاف") : tr("Turn on", "تشغيل")}</Button>
                </span>
              </div>
              {confirmOff === cashier.id && onlyManager(cashier) && <div className="grid gap-2">
                <p role="alert">{tr("This is your only manager. Without one, no PIN can take a phone out of cashier mode.", "هذا مديرك الوحيد. بدونه لا يستطيع أي رقم سري إخراج الهاتف من وضع الكاشير.")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => turnOnOff(cashier)}>{tr("Turn off anyway", "إيقاف على أي حال")}</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setConfirmOff(null)}>{tr("Keep", "إبقاء")}</Button>
                </div>
              </div>}
              {cashier.lockedUntil && Date.parse(cashier.lockedUntil) > Date.now() && <p className="text-xs">{tr("Locked after wrong PINs. Setting a new PIN unlocks.", "مقفول بعد محاولات خاطئة. الرقم الجديد يفتحه.")}</p>}
              {waiterTables && tablesFor?.id === cashier.id && (
                <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void report("tables", act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(cashier.id)}`),
                  { method: "PATCH", body: JSON.stringify({ tables: tablesFor.tables.trim() || null }) }), tr("Tables saved.", "تم حفظ الطاولات."), "cashiers")).then((ok) => { if (ok) setTablesFor(null); }); }}>
                  <Input data-help="loyalty.tables-input" className="max-w-48" dir="ltr" value={tablesFor.tables} maxLength={100} placeholder="1-5, 8" aria-label={tr("Tables", "الطاولات")}
                    onChange={(event) => setTablesFor({ id: cashier.id, tables: event.target.value })} />
                  <Button type="submit" data-help="loyalty.tables-save" disabled={busy}>{tr("Save", "حفظ")}</Button>
                  <span className="basis-full text-xs text-muted-foreground">{tr("Leave empty for every table. A phone signed in as this person gets order alerts for these tables only.", "اتركها فارغة لكل الطاولات. الهاتف المسجّل باسم هذا الشخص تصله تنبيهات طلبات هذه الطاولات فقط.")}</span>
                </form>
              )}
              {pinFor?.id === cashier.id && (
                <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); if (!pinOk(pinFor.pin)) return; void report("pin", act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(cashier.id)}`),
                  { method: "PATCH", body: JSON.stringify({ pin: typedDigits(pinFor.pin).trim() }) }), tr("PIN changed.", "تم تغيير الرقم السري."), "cashiers")).then((ok) => { if (ok) setPinFor(null); }); }}>
                  <Input data-help="loyalty.pin-input" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pinFor.pin} aria-label={tr("New PIN", "رقم جديد")}
                    onChange={(event) => setPinFor({ id: cashier.id, pin: event.target.value })} />
                  <Button type="submit" data-help="loyalty.pin-save" disabled={busy || !pinOk(pinFor.pin)}>{tr("Save", "حفظ")}</Button>
                  {pinFor.pin.length > 0 && !pinOk(pinFor.pin) && <span className="basis-full text-xs text-destructive">{tr("The PIN is 4 to 6 digits.", "الرقم السري من ٤ إلى ٦ أرقام.")}</span>}
                </form>
              )}
            </li>
          ))}
        </ul>
        <form className={waiterTables ? "grid gap-2 sm:grid-cols-[1fr_auto_8rem_7rem_auto] sm:items-end" : "grid gap-2 sm:grid-cols-[1fr_auto_8rem_auto] sm:items-end"} onSubmit={(event) => { event.preventDefault();
          if (!pinOk(newCashier.pin) || !newCashier.name.trim()) return;
          void report("add", act(() => ownerPost(businessId, pageId, "/loyalty/cashiers", { ...newCashier, name: newCashier.name.trim(), pin: typedDigits(newCashier.pin).trim(), tables: waiterTables ? newCashier.tables.trim() || null : null }), tr("Cashier added.", "تمت إضافة الكاشير."), "cashiers"))
            .then((ok) => { if (ok) setNewCashier({ name: "", role: "cashier", pin: "", tables: "" }); }); }}>
          <label data-help="loyalty.new-name" className={field}>{tr("Name", "الاسم")}<Input value={newCashier.name} maxLength={40} onChange={(event) => setNewCashier({ ...newCashier, name: event.target.value })} /></label>
          <label data-help="loyalty.new-role" className={field}>{tr("Role", "الدور")}
            <select className="h-8 rounded-lg border bg-transparent px-2 text-sm" value={newCashier.role} onChange={(event) => setNewCashier({ ...newCashier, role: event.target.value as Cashier["role"] })}>
              <option value="cashier">{tr("Cashier", "كاشير")}</option><option value="manager">{tr("Manager", "مدير")}</option>
            </select></label>
          <label data-help="loyalty.new-pin" className={field}>{tr("PIN", "الرقم السري")}<Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={newCashier.pin} aria-invalid={newPinBad ? true : undefined} onChange={(event) => setNewCashier({ ...newCashier, pin: event.target.value })} /></label>
          {waiterTables && <label className={field}>{tr("Tables (waiter)", "طاولات (للويتر)")}<Input dir="ltr" value={newCashier.tables} maxLength={100} placeholder="1-5" onChange={(event) => setNewCashier({ ...newCashier, tables: event.target.value })} /></label>}
          <Button type="submit" data-help="loyalty.add-cashier" data-help-state={helpState.add} disabled={busy || !newCashier.name.trim() || !pinOk(newCashier.pin)}>{tr("Add", "إضافة")}</Button>
          {newPinBad && <span className="text-xs text-destructive sm:col-span-5">{tr("The PIN is 4 to 6 digits.", "الرقم السري من ٤ إلى ٦ أرقام.")}</span>}
        </form>
        {errorAt("cashiers")}
      </section>

      <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Cashier mode", "وضع الكاشير")}>
        <h2 className="font-semibold" data-help={phonesMark.help} data-help-report="loyalty.phones" data-help-state={helpState.phone}>{tr("Cashier mode", "وضع الكاشير")}</h2>
        <p data-help={managerMark.help} className="text-sm text-muted-foreground">{tr("On a staff phone, open /owner/staff once (or turn on cashier mode here). The phone then shows only orders and stamps, and gets order alerts for whoever signs in there: a waiter only for their own tables. Menu, offers and publishing stay hidden until a manager's PIN is entered.",
          "على هاتف الموظف، افتح ‎/owner/staff‎ مرة واحدة (أو شغّل وضع الكاشير هنا). بعدها يعرض الهاتف الطلبات والأختام فقط، ويستلم تنبيهات الطلبات لمن سجّل الدخول عليه: النادل لطاولاته فقط. وتبقى القائمة والعروض والنشر مخفية حتى يُدخل المدير رقمه السري.")}</p>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setBusy(true); setErrorAt(null);
          setHelpState((now) => ({ ...now, counter: "saving" }));
          ownerPost(businessId, pageId, "/loyalty/counter-phones", { label: phoneLabel.trim() || null })
            .then(() => { setHelpState((now) => ({ ...now, counter: "saved" })); setCounterPhone(true); window.location.replace("/owner/"); })
            .catch((caught: unknown) => { setHelpState((now) => ({ ...now, counter: "failed" })); setErrorAt({ at: "phones", text: say(caught, ar, "phones") }); setBusy(false); }); }}>
          <Input className="max-w-56" value={phoneLabel} maxLength={40} placeholder={tr("Phone name, e.g. Front counter", "اسم الهاتف، مثل الكاشير الأمامي")} onChange={(event) => setPhoneLabel(event.target.value)} />
          <Button type="submit" data-help="loyalty.counter-mode" data-help-state={helpState.counter} disabled={busy}>{tr("Turn on cashier mode on this phone", "شغّل وضع الكاشير على هذا الهاتف")}</Button>
        </form>
        {settings.phones.length > 0 && (
          <ul className="grid gap-2 text-sm" data-help="loyalty.phones" data-help-state={helpState.phone}>
            {settings.phones.map((phone) => (
              <li key={phone.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                <span>{phone.label ?? tr("Counter phone", "هاتف كاشير")}{phone.cashierName ? ` · ${phone.cashierName}` : ""}</span>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void report("phone", act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/counter-phones/${encodeURIComponent(phone.id)}`), { method: "DELETE" }),
                  tr("Cashier mode turned off on that phone.", "تم إيقاف وضع الكاشير على ذلك الهاتف."), "phones"))}>{tr("Turn off", "إيقاف")}</Button>
              </li>
            ))}
          </ul>
        )}
        {errorAt("phones")}
      </section>

      {summary && (
        <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Last 14 days", "آخر ١٤ يومًا")} data-help="tour.loyalty.summary">
          <h2 className="font-semibold">{tr("Last 14 days", "آخر ١٤ يومًا")}</h2>
          <p className="text-sm text-muted-foreground">{tr(`${enCount(summary.cards, "guest card")} in total.`, `إجمالي بطاقات العملاء: ${summary.cards}.`)}</p>
          {summary.days.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-start text-muted-foreground"><th className="text-start font-normal">{tr("Day", "اليوم")}</th><th className="text-start font-normal">{tr("Stamps", "الأختام")}</th><th className="text-start font-normal">{tr("Free items", "الهدايا")}</th><th className="text-start font-normal">{tr("Undone", "مُلغاة")}</th></tr></thead>
              <tbody>{summary.days.map((day) => <tr key={day.day}><td dir="ltr" className="text-start">{day.day}</td><td>{day.stamps}</td><td>{day.rewards}</td><td>{day.undone}</td></tr>)}</tbody>
            </table>
          ) : <p className="text-sm">{tr("No stamps yet.", "لا توجد أختام بعد.")}</p>}
          {summary.cashiers.length > 0 && <p className="text-sm">{summary.cashiers.map((cashier) => tr(`${cashier.name}: ${enCount(cashier.stamps, "stamp")}, ${enCount(cashier.rewards, "free item")}`, `${cashier.name}: ${arCount(cashier.stamps, ["ختم واحد", "ختمان", "أختام", "ختمًا"])}، ${arCount(cashier.rewards, ["هدية واحدة", "هديتان", "هدايا", "هدية"])}`)).join(" · ")}</p>}
          {summary.flags?.length ? <ul className="grid gap-1 text-sm" aria-label={tr("Stamps to check", "أختام تحتاج مراجعة")}>{summary.flags.map((flag) => <li key={`${flag.day}${flag.name}${flag.last3}`}>
            {tr(`Check: ${flag.name} gave ${flag.firstName ?? ""} •••${flag.last3} ${enCount(flag.stamps, "stamp")} in 7 days (${flag.day}).`, `راجع: ${flag.name} أعطى ${flag.firstName ?? ""} •••${flag.last3} ${arCount(flag.stamps, ["ختم واحد", "ختمين", "أختام", "ختمًا"])} في ٧ أيام (${flag.day}).`)}</li>)}</ul> : null}
        </section>
      )}

      {!cashierOnly && <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Remove a guest", "حذف عميل")} data-help-report="loyalty.remove-confirm" data-help-state={helpState.remove}>
        <h2 className="font-semibold">{tr("Remove a guest", "حذف عميل")}</h2>
        <p className="text-sm text-muted-foreground">{tr("When a guest asks, delete their card, stamps and history. This cannot be undone.", "عند طلب العميل، احذف بطاقته وأختامه وسجله. لا يمكن التراجع.")}</p>
        <div className="flex flex-wrap gap-2">
          <Input data-help="loyalty.remove-phone" className="max-w-56" type="tel" inputMode="tel" dir="ltr" value={guestPhone} onChange={(event) => { setGuestPhone(event.target.value); setConfirmRemove(false); }} aria-label={tr("Guest's phone number", "رقم هاتف العميل")} />
          {confirmRemove ? (
            <Button type="button" data-help="loyalty.remove-confirm" variant="destructive" disabled={busy} onClick={() => void report("remove", act(() => ownerPost(businessId, pageId, "/loyalty/remove-guest", { phone: guestPhone }),
              tr("Guest removed.", "تم حذف العميل."), "guest")).then((ok) => { setConfirmRemove(false); if (ok) setGuestPhone(""); })}>{tr("Yes, delete the card", "نعم، احذف البطاقة")}</Button>
          ) : (
            <Button type="button" data-help="loyalty.remove" variant="outline" disabled={!guestPhone.trim()} onClick={() => setConfirmRemove(true)}>{tr("Remove", "حذف")}</Button>
          )}
        </div>
        {errorAt("guest")}
      </section>}

      {!cashierOnly && program.enabled && <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Fix a guest's stamps", "تصحيح أختام عميل")} data-help="tour.loyalty.fix" data-help-report="loyalty.fix-confirm" data-help-state={helpState.fix}>
        <h2 className="font-semibold">{tr("Fix a guest's stamps", "تصحيح أختام عميل")}</h2>
        <div className="flex flex-wrap gap-2">
          <Input data-help="loyalty.fix-phone" className="max-w-56" type="tel" inputMode="tel" dir="ltr" value={fixPhone} aria-label={tr("Guest's phone number", "رقم هاتف العميل")}
            onChange={(event) => { setFixPhone(event.target.value); setFixCard(null); setConfirmFix(false); }} />
          <Button type="button" data-help="loyalty.fix-find" variant="outline" disabled={busy || !fixPhone.trim()} onClick={() => void (async () => {
            setErrorAt(null); setNotice(null); setConfirmFix(false);
            try { const card = await ownerPost<GuestCard>(businessId, pageId, "/loyalty/guest-card", { phone: fixPhone }); setFixCard(card); setFixStamps(card.stamps); }
            catch (caught) { setFixCard(null); setErrorAt({ at: "fix", text: say(caught, ar, "fix") }); }
          })()}>{tr("Find", "بحث")}</Button>
        </div>
        {fixCard && <div className="grid gap-3">
          <p className="text-sm">{`${fixCard.firstName ? `${fixCard.firstName} · ` : ""}•••${fixCard.last3} · ${fixCard.stamps} ${tr("stamps", "أختام")} · ${fixCard.rewardsReady} ${tr("rewards ready", "مكافآت جاهزة")}`}</p>
          {fixCard.stampDates?.length || fixCard.rewardDates?.length ? <p className="text-sm text-muted-foreground">{[
            fixCard.stampDates?.length ? tr(`Latest stamps: ${fixCard.stampDates.map(shortDay).join(", ")}`, `آخر الأختام: ${fixCard.stampDates.map(shortDay).join("، ")}`)
              + (fixCard.stamps > fixCard.stampDates.length ? tr(` (+${fixCard.stamps - fixCard.stampDates.length} with no date)`, ` (+${fixCard.stamps - fixCard.stampDates.length} بدون تاريخ)`) : "") : "",
            fixCard.lastStampBy ? tr(`last by ${fixCard.lastStampBy}`, `الأخير من ${fixCard.lastStampBy}`) : "",
            fixCard.rewardDates?.length ? tr(`Free items: ${fixCard.rewardDates.map(shortDay).join(", ")}`, `الهدايا: ${fixCard.rewardDates.map(shortDay).join("، ")}`) : "",
          ].filter(Boolean).join(" · ")}</p> : null}
          <div data-help="loyalty.fix-card" className="flex items-center gap-3">
            <Button type="button" variant="outline" size="touch-icon" aria-label={tr("Remove one stamp", "إنقاص ختم")} disabled={busy || fixStamps <= 0 || confirmFix} onClick={() => setFixStamps(fixStamps - 1)}>−</Button>
            <span className="min-w-12 text-center text-2xl font-semibold" aria-live="polite">{fixStamps}</span>
            <Button type="button" variant="outline" size="touch-icon" aria-label={tr("Add one stamp", "إضافة ختم")} disabled={busy || fixStamps >= fixCard.stampsNeeded * 10 || confirmFix} onClick={() => setFixStamps(fixStamps + 1)}>+</Button>
            {confirmFix ? <Button type="button" data-help="loyalty.fix-confirm" variant="destructive" disabled={busy} onClick={() => void report("fix", act(() => ownerPost(businessId, pageId, "/loyalty/fix-count", { phone: fixPhone, stamps: fixStamps }), tr("Saved.", "تم الحفظ."), "fix")).then((ok) => {
              setConfirmFix(false); if (ok) setFixCard({ ...fixCard, stamps: fixStamps, rewardsReady: Math.floor(fixStamps / fixCard.stampsNeeded) });
            })}>{tr("Confirm change", "تأكيد التغيير")}</Button> : <Button type="button" disabled={busy || fixStamps === fixCard.stamps} onClick={() => setConfirmFix(true)}>{tr("Save", "حفظ")}</Button>}
          </div>
          {confirmFix && <p role="alert">{tr(`Change stamps from ${fixCard.stamps} to ${fixStamps}?`, `تغيير الأختام من ${fixCard.stamps} إلى ${fixStamps}؟`)}</p>}
        </div>}
        {errorAt("fix")}
      </section>}
    </div>
  );
}

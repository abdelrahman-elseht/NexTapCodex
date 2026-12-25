/** Staff schedules operation panel. */
import { useEffect, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { staffApi, type StaffSchedule } from "../../staff-api";
import { AsyncRegion as Region, useRequest } from "../../staff-state";
import { Field, PageSelector, StillNeeded, operationError } from "../shared";
import { ConfirmSheet } from "../confirm-sheet";
import { OfferFields, validateOfferDraft, type OfferDraft } from "@/apps/shared/offer-fields";
import { scheduleKindLabel, scheduleStateLabel, scheduleSummaryLines } from "./schedule-summary";
import { datedFormValues, datedTimes } from "./schedule-form";

/** A publish answer for a page never published: weekly hours answer no publication, the others say so. */
/** Weekly hours and a change that already started reach customers at once; the rest wait for their start. */
function startsLater(record: StaffSchedule) {
  return record.kind !== "weekly_hours" && Boolean(record.startsAtUtc) && Date.parse(record.startsAtUtc!) > Date.now();
}
function unpublishedPage(data: unknown): boolean {
  const answer = data as { publication?: unknown; pagePublished?: boolean } | null;
  return answer?.publication === null || answer?.pagePublished === false;
}

const draftNeeded = {
  weekly_hours: ["at least one open day", "يوم عمل واحد على الأقل"], availability_override: ["open or closed", "مفتوح أو مغلق"],
  announcement: ["the announcement", "نص الإعلان"], offer: ["the offer details", "تفاصيل العرض"],
} as const;

export function PageSchedules({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const [pageId, setPageId] = useState("");
  const [selectedPageId, setSelectedPageId] = useState("");
  const schedules = useRequest((signal) => selectedPageId ? staffApi.schedules(businessId, selectedPageId, signal) : Promise.resolve({ data: [] as StaffSchedule[] }), `schedules:${businessId}:${selectedPageId}`);
  const ar = locale === "ar";
  // Products for the offer picker; a page without a catalog simply offers none.
  const catalogProducts = useRequest((signal) => (selectedPageId ? staffApi.catalogProducts(businessId, selectedPageId, signal).catch(() => []) : Promise.resolve([] as Array<{ id: string; title: string }>)).then((data) => ({ data })), `schedule-products:${businessId}:${selectedPageId}`);
  const products = catalogProducts.state.status === "success" ? catalogProducts.state.data : [];
  const [kind, setKind] = useState<"weekly_hours" | "availability_override" | "announcement" | "offer">("announcement"); const [scheduleId, setScheduleId] = useState(""); const [timezone, setTimezone] = useState("Africa/Cairo"); const [draft, setDraft] = useState(""); const [allDay, setAllDay] = useState(false); const [start, setStart] = useState(""); const [end, setEnd] = useState(""); // Each answer is said once, by the button that asked: the list's (publish, cancel) or the form's (save).
  const [scheduleMessage, setScheduleMessage] = useState(""); const [saveMessage, setSaveMessage] = useState(""); const [pending, setPending] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<StaffSchedule | null>(null); const [publishTarget, setPublishTarget] = useState<StaffSchedule | null>(null);
  const records = schedules.state.status === "success" ? schedules.state.data : [];
  // What was typed for each kind, so trying another kind and coming back loses nothing.
  const [typed, setTyped] = useState<Record<string, string>>({});
  async function save(event: FormEvent) { event.preventDefault(); if (!selectedPageId) return; const id = scheduleId || crypto.randomUUID(); if (kind === "offer" && validateOfferDraft(parseDraft(draft)).length) { setSaveMessage(ar ? "أصلح حقول العرض قبل الحفظ." : "Fix the offer fields before saving."); return; } const dated = kind === "weekly_hours" || (kind === "announcement" && !start && !end) ? null : datedTimes({ allDay, start, end, timezone }, locale); if (dated && "problem" in dated) { setSaveMessage(dated.problem); return; } setPending(true); setSaveMessage(""); setScheduleMessage(""); try { const current = records.find((record) => record.id === id); const payload = { kind, expectedRevision: Number(current?.revision ?? 0), expectedGeneration: Number(current?.generation ?? 0), timezone, allDay: Boolean(dated) && allDay, draft: JSON.parse(draft) as unknown, ...(dated ?? {}), idempotencyKey: crypto.randomUUID() }; await staffApi.saveSchedule(businessId, selectedPageId, id, payload); setScheduleId(id); setSaveMessage(ar ? "تم حفظ المسودة." : "Schedule draft saved."); schedules.reload(); } catch (error) { setSaveMessage(operationError(error, ar, schedules.reload)); } finally { setPending(false); } }
  /** Loads a schedule into the editor, or clears it for a new one (null). */
  function edit(record: StaffSchedule | null) {
    setTyped({}); setScheduleId(record?.id ?? ""); setKind(record?.kind ?? "announcement"); setTimezone(record?.timezone ?? "Africa/Cairo"); setAllDay(record?.allDay ?? false);
    const times = record ? datedFormValues(record) : { start: "", end: "" }; setStart(times.start); setEnd(times.end);
    setDraft(record && record.draft !== null && record.draft !== undefined ? JSON.stringify(record.draft) : ""); setScheduleMessage(""); setSaveMessage("");
  }
  /** Another kind starts from what its boxes show (open or closed shows Closed), or from the edited schedule's own draft. */
  function chooseKind(next: typeof kind) {
    const record = records.find((item) => item.id === scheduleId && item.kind === next);
    setTyped({ ...typed, [kind]: draft }); setKind(next);
    setDraft(typed[next] ?? (record?.draft ? JSON.stringify(record.draft) : next === "availability_override" ? JSON.stringify({ state: "closed" }) : ""));
  }
  async function publish(record: StaffSchedule) { setPending(true); setScheduleMessage(""); setSaveMessage(""); try { const idempotencyKey = crypto.randomUUID(); const result = await staffApi.publishSchedule(businessId, selectedPageId, record.id, { expectedRevision: record.revision, expectedGeneration: record.generation, operationId: crypto.randomUUID(), idempotencyKey }); setScheduleMessage(unpublishedPage(result.data) ? (ar ? "تم الحفظ. الصفحة لم تُنشر بعد، فيظهر للعملاء بعد نشرها." : "Saved. The page isn't published yet, so customers see it once it is.") : ar ? "تم إرسال طلب النشر." : "Schedule sent for publishing."); schedules.reload(); } catch (error) { setScheduleMessage(operationError(error, ar, schedules.reload)); } finally { setPending(false); } }
  async function cancel(record: StaffSchedule) { setPending(true); setScheduleMessage(""); try { await staffApi.cancelSchedule(businessId, selectedPageId, record.id, { expectedRevision: record.revision, expectedGeneration: record.generation, idempotencyKey: crypto.randomUUID() }); setScheduleMessage(ar ? "تم إلغاء الجدول." : "Schedule cancelled."); schedules.reload(); setCancelTarget(null); } catch (error) { setScheduleMessage(operationError(error, ar, schedules.reload)); } finally { setPending(false); } }
  return <><div className="grid gap-4"><form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setSelectedPageId(pageId); }}><div className="min-w-56 flex-1"><PageSelector businessId={businessId} label={ar ? "الصفحة" : "Page"} locale={locale} value={pageId} onChange={setPageId} /></div><Button type="submit" size="touch" variant="outline" disabled={!pageId}><Search aria-hidden="true" />{ar ? "تحميل الجداول" : "Load schedules"}</Button></form>
    {selectedPageId && <><Card><CardHeader><CardTitle>{ar ? "سجلات الجدولة" : "Schedule records"}</CardTitle><CardDescription>{ar ? "عدّل جدولاً أو انشره أو ألغِه." : "Edit, publish or cancel a schedule."}</CardDescription></CardHeader><CardContent className="grid gap-4"><Region state={schedules.state} retry={schedules.reload} empty={<EmptyState title={ar ? "لا توجد جداول" : "No schedules"} description={ar ? "أنشئ جدولاً جديداً أدناه." : "Create the first schedule below."} />}>{(data) => Array.isArray(data) && data.length ? <ul className="grid gap-3">{data.map((record) => <li key={String(record.id)} className="grid gap-2 border-b pb-3 text-sm last:border-0"><div className="flex flex-wrap items-center justify-between gap-3"><div className="grid gap-1"><span className="font-medium">{scheduleKindLabel(record.kind, locale)} · {scheduleStateLabel(record.state, locale)}</span><ul className="grid gap-0.5">{scheduleSummaryLines(record, locale).map((line, index) => <li key={index} dir="auto">{line}</li>)}</ul>{record.kind !== "weekly_hours" && <span className="text-xs text-muted-foreground">{ar ? "بتوقيت" : "Times in"} <bdi>{String(record.timezone)}</bdi></span>}</div><div className="flex flex-wrap gap-2">{record.state !== "cancelled" && record.state !== "completed" && <><Button type="button" size="touch" variant="outline" disabled={pending} onClick={() => edit(record)}>{ar ? "تعديل" : "Edit"}</Button><Button type="button" size="touch" variant="outline" disabled={pending} onClick={() => setPublishTarget(record)}>{ar ? "نشر الجدول" : "Publish schedule"}</Button><Button type="button" size="touch" variant="destructive" disabled={pending} onClick={() => setCancelTarget(record)}>{ar ? "إلغاء الجدول" : "Cancel schedule"}</Button></>}</div></div></li>)}</ul> : <EmptyState title={ar ? "لا توجد جداول" : "No schedules"} description={ar ? "أنشئ جدولاً جديداً أدناه." : "Create the first schedule below."} />}</Region>{scheduleMessage && <p role="status" className="text-sm text-muted-foreground">{scheduleMessage}</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle>{scheduleId ? (ar ? "تعديل الجدول" : "Edit schedule") : (ar ? "جدول جديد" : "New schedule")}</CardTitle><CardDescription>{ar ? "يُحفظ كمسودة؛ انشره من القائمة أعلاه." : "Saved as a draft; publish it from the list above."}</CardDescription>{scheduleId && <Button type="button" variant="outline" size="touch" className="justify-self-start" onClick={() => edit(null)}>{ar ? "جدول جديد بدلاً من ذلك" : "Start a new schedule instead"}</Button>}</CardHeader><CardContent><form className="grid gap-3" onSubmit={save}><div className="grid gap-1.5 text-sm font-medium"><label htmlFor="schedule-kind">{ar ? "نوع الجدول" : "Schedule kind"}</label><Select items={(["weekly_hours", "availability_override", "announcement", "offer"] as const).map((value) => ({ value, label: scheduleKindLabel(value, locale) }))} value={kind} onValueChange={(value) => { if (value && value !== kind && ["weekly_hours", "availability_override", "announcement", "offer"].includes(value)) chooseKind(value as typeof kind); }}><SelectTrigger id="schedule-kind" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="weekly_hours">{scheduleKindLabel("weekly_hours", locale)}</SelectItem><SelectItem value="availability_override">{scheduleKindLabel("availability_override", locale)}</SelectItem><SelectItem value="announcement">{scheduleKindLabel("announcement", locale)}</SelectItem><SelectItem value="offer">{scheduleKindLabel("offer", locale)}</SelectItem></SelectContent></Select></div><Field id="schedule-timezone" label={ar ? "المنطقة الزمنية" : "Time zone"} value={timezone} onChange={setTimezone} required help={ar ? "الأوقات أدناه بهذا التوقيت، مثل Africa/Cairo." : "The times below are in this time zone, for example Africa/Cairo."} />{kind !== "weekly_hours" && <><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={allDay} onChange={(event) => { setAllDay(event.target.checked); setStart(start.slice(0, 10)); setEnd(end.slice(0, 10)); }} />{ar ? "أيام كاملة" : "Whole days"}</label><DateTimeField id="schedule-start" label={allDay ? (ar ? "اليوم الأول" : "First day") : (ar ? "يبدأ" : "Starts")} allDay={allDay} value={start} onChange={setStart} /><DateTimeField id="schedule-end" label={allDay ? (ar ? "اليوم الأخير" : "Last day") : (ar ? "ينتهي" : "Ends")} allDay={allDay} value={end} min={start} onChange={setEnd} />{kind === "announcement" && <p className="text-xs text-muted-foreground">{ar ? "اترك التاريخين فارغين ليظهر الإعلان دون موعد انتهاء." : "Leave both empty to show the announcement with no end date."}</p>}</>}<ScheduleDraftFields kind={kind} value={draft} onChange={setDraft} locale={locale} products={products} /><Button type="submit" size="touch" disabled={pending || !draft.trim()}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ المسودة" : "Save schedule draft"}</Button>{!pending && <StillNeeded locale={locale} items={[!draft.trim() && draftNeeded[kind][ar ? 1 : 0]]} />}{saveMessage && <p role="status" className="text-sm text-muted-foreground">{saveMessage}</p>}</form></CardContent></Card></>}
    </div><ConfirmSheet open={publishTarget !== null} locale={locale} title={ar ? "نشر هذا التغيير المجدول؟" : "Publish this planned change?"} confirm={ar ? "نشره" : "Publish it"}
      onClose={() => setPublishTarget(null)} onConfirm={() => { if (publishTarget) void publish(publishTarget); }}>
      {publishTarget && <>
        <p className="font-medium text-foreground">{scheduleKindLabel(publishTarget.kind, locale)}</p>
        {scheduleSummaryLines(publishTarget, locale).map((line, index) => <p key={index} dir="auto">{line}</p>)}
        <p>{startsLater(publishTarget) ? (ar ? "يراه العملاء عندما يبدأ. يمكنك إلغاؤه لاحقًا." : "Customers see it when it starts. You can cancel it later.") : (ar ? "يراه العملاء الآن. يمكنك إلغاؤه لاحقًا." : "Customers see it now. You can cancel it later.")}</p>
      </>}
    </ConfirmSheet>
    <AlertDialog open={Boolean(cancelTarget)} onOpenChange={(open) => { if (!open && !pending) setCancelTarget(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{ar ? "إلغاء الجدول؟" : "Cancel this schedule?"}</AlertDialogTitle><AlertDialogDescription>{ar ? "سيتوقف هذا الجدول ولن يُنشر. لا يمكن التراجع عن ذلك." : "The schedule stops and won't be published. This can't be undone."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={pending}>{ar ? "العودة" : "Keep schedule"}</AlertDialogCancel><AlertDialogAction disabled={pending || !cancelTarget} onClick={(event) => { event.preventDefault(); if (cancelTarget) void cancel(cancelTarget); }}>{pending ? (ar ? "جارٍ الإلغاء…" : "Cancelling…") : ar ? "تأكيد الإلغاء" : "Cancel schedule"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></>;
}
export function readScheduleDraftFields(kind: "weekly_hours" | "availability_override" | "announcement" | "offer", value: string) {
  let parsed: unknown;
  try { parsed = value ? JSON.parse(value) : undefined; } catch { parsed = undefined; }
  if (kind === "weekly_hours") {
    const entries = Array.isArray(parsed) ? parsed : [];
    const toTime = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
    return { days: Array.from({ length: 7 }, (_, weekday) => {
      const entry = entries.find((item): item is { weekday: number; startMinute: number; endMinute: number } => item && typeof item === "object" && (item as { weekday?: unknown }).weekday === weekday && Number.isFinite((item as { startMinute?: unknown }).startMinute) && Number.isFinite((item as { endMinute?: unknown }).endMinute));
      return { weekday, open: Boolean(entry), start: entry ? toTime(entry.startMinute) : "09:00", end: entry ? toTime(entry.endMinute) : "17:00" };
    }) };
  }
  if (kind === "availability_override") return { override: parsed && typeof parsed === "object" && (parsed as { state?: unknown }).state === "open" ? "open" : "closed" };
  if (kind === "announcement") {
    const message = parsed && typeof parsed === "object" ? (parsed as { message?: { en?: unknown; ar?: unknown } }).message : undefined;
    return { english: typeof message?.en === "string" ? message.en : "", arabic: typeof message?.ar === "string" ? message.ar : "" };
  }
  return {};
}
function parseDraft(value: string): unknown { try { return value ? JSON.parse(value) : undefined; } catch { return undefined; } }
export function ScheduleDraftFields({ kind, value, onChange, locale, products = [] }: { kind: "weekly_hours" | "availability_override" | "announcement" | "offer"; value: string; onChange: (value: string) => void; locale: "en" | "ar"; products?: Array<{ id: string; title: string }> }) {
  const ar = locale === "ar";
  const [days, setDays] = useState(() => Array.from({ length: 7 }, (_, weekday) => ({ weekday, open: false, start: "09:00", end: "17:00" })));
  const [override, setOverride] = useState("closed");
  const [english, setEnglish] = useState("");
  const [arabic, setArabic] = useState("");
  useEffect(() => {
    const fields = readScheduleDraftFields(kind, value);
    if ("days" in fields && fields.days) setDays(fields.days);
    if ("override" in fields && fields.override) setOverride(fields.override);
    if ("english" in fields && fields.english !== undefined) { setEnglish(fields.english); setArabic(fields.arabic ?? ""); }
  }, [kind, value]);
  function updateDays(update: (current: typeof days) => typeof days) { const next = update(days); setDays(next); onChange(JSON.stringify(next.filter((day) => day.open).map((day) => ({ weekday: day.weekday, startMinute: Number(day.start.slice(0, 2)) * 60 + Number(day.start.slice(3)), endMinute: Number(day.end.slice(0, 2)) * 60 + Number(day.end.slice(3)), allDay: false })))); }
  if (kind === "weekly_hours") return <fieldset className="grid gap-2"><legend className="text-sm font-medium">{ar ? "ساعات الأسبوع" : "Weekly hours"}</legend><p className="text-xs text-muted-foreground">{ar ? "الأيام من الأحد إلى السبت؛ اترك اليوم مغلقاً عند عدم توفر ساعات." : "Sunday through Saturday. Leave a day unchecked when it is closed."}</p>{days.map((day) => <div key={day.weekday} className="grid items-center gap-2 rounded-md border p-2 sm:grid-cols-[minmax(8rem,1fr)_minmax(7rem,auto)_minmax(7rem,auto)]"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={day.open} aria-label={`${ar ? "فتح" : "Open"} ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day.weekday]}`} onChange={(event) => updateDays((current) => current.map((entry) => entry.weekday === day.weekday ? { ...entry, open: event.target.checked } : entry))} />{(ar ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"])[day.weekday]}</label><label className="grid gap-1 text-xs text-muted-foreground">{ar ? "يفتح" : "Opens"}<input aria-label={`${ar ? "يفتح" : "Opens"} ${(ar ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"])[day.weekday]}`} type="time" disabled={!day.open} value={day.start} className="h-11 rounded-md border bg-background px-2 text-sm text-foreground" onChange={(event) => updateDays((current) => current.map((entry) => entry.weekday === day.weekday ? { ...entry, start: event.target.value } : entry))} /></label><label className="grid gap-1 text-xs text-muted-foreground">{ar ? "يغلق" : "Closes"}<input aria-label={`${ar ? "يغلق" : "Closes"} ${(ar ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"])[day.weekday]}`} type="time" disabled={!day.open} value={day.end} className="h-11 rounded-md border bg-background px-2 text-sm text-foreground" onChange={(event) => updateDays((current) => current.map((entry) => entry.weekday === day.weekday ? { ...entry, end: event.target.value } : entry))} /></label></div>)}</fieldset>;
  if (kind === "availability_override") return <label className="grid gap-1.5 text-sm font-medium">{ar ? "حالة التوفر خلال الفترة" : "Availability for this date range"}<select className="h-11 rounded-md border bg-background px-3" value={override} onChange={(event) => { setOverride(event.target.value); onChange(JSON.stringify({ state: event.target.value })); }}><option value="closed">{ar ? "مغلق" : "Closed"}</option><option value="open">{ar ? "مفتوح" : "Open"}</option></select><span className="text-xs font-normal text-muted-foreground">{ar ? "حدد التواريخ أدناه؛ ستسري هذه الحالة خلالها." : "Choose the date range below; this state applies for that period."}</span></label>;
  if (kind === "announcement") return <div className="grid gap-3"><Field id="schedule-announcement-en" label={ar ? "الإعلان بالإنجليزية" : "Announcement in English"} value={english} onChange={(text) => { setEnglish(text); onChange(JSON.stringify({ message: { en: text, ar: arabic } })); }} required /><Field id="schedule-announcement-ar" label={ar ? "الإعلان بالعربية" : "Announcement in Arabic"} value={arabic} onChange={(text) => { setArabic(text); onChange(JSON.stringify({ message: { en: english, ar: text } })); }} required /></div>;
  const offer = parseDraft(value);
  return <OfferFields value={offer && typeof offer === "object" ? offer as OfferDraft : { productIds: [], discount: { type: "percent", value: 1 } }} onChange={(next) => onChange(JSON.stringify(next))} products={products} locale={locale} />;
}

/** Date-time box in the page's time zone; a plain date box for whole days. */
function DateTimeField({ id, label, allDay, value, min, onChange }: { id: string; label: string; allDay: boolean; value: string; min?: string; onChange: (value: string) => void }) {
  return <label className="grid gap-1.5 text-sm font-medium" htmlFor={id}>{label}<Input id={id} type={allDay ? "date" : "datetime-local"} value={value} min={min || undefined} onChange={(event) => onChange(event.target.value)} /></label>;
}

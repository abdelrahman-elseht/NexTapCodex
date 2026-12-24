// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/apps/shared/components/ui/dropdown-menu";
import { Badge } from "@/apps/shared/components/ui/badge";
import { ownerGet, ownerPost, ownerPut } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import { PublishingLabel, publishUnconfirmed, publishUnconfirmedText, slowPublishText, useSlowPublish } from "../publish-feedback";
import { utcToLocalInput, localInputToUtc, utcOffsetAt } from "@/apps/owner/schedule-time";
import type { ContextProps, Schedule } from "../types";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerScheduleDraftFields, ownerScheduleDraft, readOwnerScheduleFields, type OwnerScheduleKind } from "@/apps/owner/schedule-editor";
import { ownerScheduleSaveEnvelope } from "@/apps/owner/schedule-envelope";
import { validateOfferDraft } from "@/apps/shared/offer-fields";
import { announcementOverlap, scheduleIsClosed, scheduleKindLabel, scheduleSaveProblem, scheduleStateLabel, scheduleWhenLabel } from "@/apps/owner/schedule-labels";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";

export default function Schedules({ businessId, pageId, locale }: ContextProps) {
  const [items, setItems] = useState<Schedule[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Schedule | null>(null);
  // The editor stays closed until the owner picks a schedule or starts a new one, so the list shows first.
  const [editorOpen, setEditorOpen] = useState(false);
  const [kind, setKind] = useState<OwnerScheduleKind>("weekly_hours");
  const [timezone, setTimezone] = useState("Africa/Cairo");
  const [allDay, setAllDay] = useState(false);
  const [selectedUtcOffset, setSelectedUtcOffset] = useState("");
  // Owners pick dates and times in the page's time zone; the API gets UTC instants.
  const [startLocal, setStartLocal] = useState("");
  const [endLocal, setEndLocal] = useState("");
  const [draft, setDraft] = useState<unknown>([]);
  const [products, setProducts] = useState<Array<{ id: string; title: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [publishing, setPublishing] = useState(false);
  const slowPublish = useSlowPublish(publishing);
  // The result shows at the top of the screen and the button is in the editor below, so a phone is scrolled up to it.
  const [publishEnded, setPublishEnded] = useState(0);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (publishEnded) noticeRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" }); }, [publishEnded]);
  const [cancelId, setCancelId] = useState("");
  const [draftIdempotencyKey, setDraftIdempotencyKey] = useState("");
  async function load() {
    setLoading(true);
    setError(null);
    try {
      const result = await ownerGet<{ schedules: Schedule[] }>(
        businessId,
        pageId,
        "/schedules",
      );
      setItems(result.schedules);
    } catch (e) {
      setError(asError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [businessId, pageId]);
  useEffect(() => {
    let active = true;
    void ownerGet<{ products: Array<{ id: string; title: { en?: string; ar?: string } }> }>(businessId, pageId, "/catalog").then((result) => {
      if (active) setProducts(result.products.map((product) => ({ id: product.id, title: product.title.en || product.title.ar || product.id })));
    }).catch(() => {
      // No catalog (404) or no catalog entitlement: the offer form shows its empty-catalog notice.
      if (active) setProducts([]);
    });
    return () => { active = false; };
  }, [businessId, pageId]);
  function edit(schedule?: Schedule) {
    setEditorOpen(true);
    setSelected(schedule ?? null);
    const nextKind = schedule?.kind ?? "weekly_hours";
    setKind(nextKind);
    setTimezone(schedule?.timezone ?? "Africa/Cairo");
    setAllDay(schedule?.allDay ?? false);
    setSelectedUtcOffset(schedule?.selectedUtcOffset ?? "");
    setStartLocal(utcToLocalInput(schedule?.startsAtUtc, schedule?.timezone ?? "Africa/Cairo"));
    setEndLocal(utcToLocalInput(schedule?.endsAtUtc, schedule?.timezone ?? "Africa/Cairo"));
    const nextDraft = schedule?.draft ?? (nextKind === "weekly_hours" ? [] : {});
    setDraft(nextDraft);
    setNotice("");
  }
  const startsAtUtc = localInputToUtc(startLocal, timezone);
  const endsAtUtc = localInputToUtc(endLocal, timezone);
  const saveProblem = scheduleSaveProblem({ kind, startsAtUtc, endsAtUtc, draft }, locale);
  const overlapWarning = kind === "announcement" ? announcementOverlap(items, { ...(selected ? { id: selected.id } : {}), startsAtUtc, endsAtUtc }, locale) : "";
  async function save() {
    if (saveProblem) { setNotice(saveProblem); return; }
    if (kind === "offer" && validateOfferDraft(draft).length) { setNotice(locale === "en" ? "Fix the offer fields before saving." : "أصلح حقول العرض قبل الحفظ."); return; }
    setBusy(true);
    setNotice("");
    const id = selected?.id ?? crypto.randomUUID();
    const idempotencyKey = draftIdempotencyKey || crypto.randomUUID();
    setDraftIdempotencyKey(idempotencyKey);
    try {
      const saved = await ownerPut<Schedule>(
        businessId,
        pageId,
        `/schedules/${encodeURIComponent(id)}`,
        ownerScheduleSaveEnvelope({
          kind,
          expectedRevision: selected?.revision ?? 0,
          expectedGeneration: selected?.generation ?? 0,
          timezone,
          allDay,
          selectedUtcOffset: allDay && startsAtUtc ? utcOffsetAt(startsAtUtc, timezone) || selectedUtcOffset : selectedUtcOffset,
          startsAtUtc,
          endsAtUtc,
          draft,
          idempotencyKey,
          existing: selected,
        }),
      );
      setSelected(saved);
      setDraftIdempotencyKey("");
      setNotice(
        locale === "en" ? "Schedule draft saved." : "تم حفظ مسودة الجدول.",
      );
      await load();
    } catch (e) {
      setNotice(asError(e).message);
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!selected) return;
    setBusy(true);
    setPublishing(true);
    setNotice("");
    try {
      await ownerPost(
        businessId,
        pageId,
        `/schedules/${encodeURIComponent(selected.id)}/publish`,
        {
          expectedRevision: selected.revision,
          expectedGeneration: selected.generation,
          operationId: crypto.randomUUID(),
          idempotencyKey: crypto.randomUUID(),
        },
      );
      // Publishing weekly hours also publishes the whole page (routes/domain.ts schedule publish), so the hours show at once.
      setNotice(
        selected.kind !== "weekly_hours"
          ? (locale === "en" ? "Schedule published." : "تم نشر الجدول.")
          : locale === "en"
            ? "Schedule published. Your page was published too, so the new weekly hours show now."
            : "تم نشر الجدول. نُشرت صفحتك أيضًا، فتظهر ساعات العمل الجديدة الآن.",
      );
      await load();
    } catch (e) {
      // With no answer it may have been published: say so and read the list again.
      if (publishUnconfirmed(e)) {
        setNotice(publishUnconfirmedText(locale));
        await load();
      } else setNotice(asError(e).message);
    } finally {
      setBusy(false);
      setPublishing(false);
      setPublishEnded((count) => count + 1);
    }
  }
  async function cancel() {
    const schedule = items.find((item) => item.id === cancelId);
    if (!schedule) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await ownerPost<{ publication?: unknown }>(
        businessId,
        pageId,
        `/schedules/${encodeURIComponent(schedule.id)}/cancel`,
        {
          expectedRevision: schedule.revision,
          expectedGeneration: schedule.generation,
          idempotencyKey: crypto.randomUUID(),
        },
      );
      setCancelId("");
      if (selected?.id === schedule.id) setSelected(null);
      setNotice(result?.publication
        ? (locale === "en" ? "Schedule cancelled. The live page no longer shows it." : "تم إلغاء الجدول ولم يعد يظهر في الصفحة المنشورة.")
        : (locale === "en" ? "Schedule cancelled." : "تم إلغاء الجدول."));
      await load();
    } catch (e) {
      setNotice(asError(e).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div data-testid="owner-main" data-page="owner-schedules">
      <PageHeader
        title={labels[locale].schedules}
        description={
          locale === "en"
            ? "Plan changes to your page ahead of time, so they go live on their own."
            : "خطّط لتغييرات صفحتك مسبقاً لتظهر وحدها في وقتها."
        }
        actions={
          <Button type="button" size="touch" data-quick-action="new-schedule" onClick={() => edit()}>
            <Plus aria-hidden="true" />
            {locale === "en" ? "New schedule" : "جدول جديد"}
          </Button>
        }
      />
      {notice && (
        <p ref={noticeRef} role="status" aria-live="polite" className="mb-3 text-sm">
          {notice}
        </p>
      )}
      <Frame
        title={locale === "en" ? "Scheduled updates" : "التحديثات المجدولة"}
      >
        {loading ? (
          <LoadingState label={locale === "ar" ? "جارٍ تحميل الجداول" : "Loading schedules"} />
        ) : error ? (
          <ErrorState
            error={{ code: "schedules_load_failed", message: error.message }}
            onRetry={() => void load()}
          />
        ) : !items.length ? (
          <EmptyState
            title={
              locale === "en"
                ? "No scheduled updates"
                : "لا توجد تحديثات مجدولة"
            }
            description={
              locale === "en"
                ? "Tap New schedule, choose what changes and when, then publish it."
                : "اضغط جدول جديد، واختر ما يتغير ومتى، ثم انشره."
            }
            action={
              <Button type="button" size="touch" onClick={() => edit()}>
                <Plus aria-hidden="true" />
                {locale === "en" ? "New schedule" : "جدول جديد"}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    {scheduleKindLabel(item.kind, locale)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {scheduleWhenLabel(item, locale)}
                  </p>
                </div>
                <Badge variant="secondary">{scheduleStateLabel(item.state, locale)}</Badge>
                <div className="flex flex-wrap gap-2">
                  {!scheduleIsClosed(item.state) && (
                    <Button
                      type="button"
                      size="touch"
                      variant="outline"
                      onClick={() => edit(item)}
                    >
                      {locale === "en" ? "Edit" : "تحرير"}
                    </Button>
                  )}
                  {!scheduleIsClosed(item.state) && (
                    <Button
                      type="button"
                      size="touch"
                      variant="ghost"
                      onClick={() => setCancelId(item.id)}
                    >
                      {locale === "en" ? "Cancel schedule" : "إلغاء الجدول"}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Frame>
      {editorOpen && <Frame
        title={
          locale === "en"
            ? selected
              ? "Edit schedule"
              : "New schedule"
            : selected
              ? "تحرير الجدول"
              : "جدول جديد"
        }
      >
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1 text-sm">
              <span>{locale === "en" ? "Schedule type" : "نوع الجدول"}</span>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      size="touch"
                      variant="outline"
                      className="w-full justify-between"
                    />
                  }
                >
                  {scheduleKindLabel(kind, locale)}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {([
                    "weekly_hours",
                    "availability_override",
                    "announcement",
                    "offer",
                  ] as const).map((item) => (
                    <DropdownMenuItem
                      key={item}
                      disabled={Boolean(selected && selected.kind !== item)}
                      onClick={() => {
                        setKind(item);
                        if (!selected) {
                          const initial = item === "weekly_hours" ? [] : {};
                          setDraft(initial);
                        }
                      }}
                    >
                      {scheduleKindLabel(item, locale)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <label className="grid gap-1 text-sm">
              {locale === "en" ? "Time zone" : "المنطقة الزمنية"}
              <Input
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
                placeholder="Africa/Cairo"
              />
            </label>
          </div>
          {kind !== "weekly_hours" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                {locale === "en" ? "Starts" : "يبدأ"}
                <Input
                  type="datetime-local"
                  value={startLocal}
                  onChange={(event) => setStartLocal(event.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm">
                {locale === "en" ? "Ends" : "ينتهي"}
                <Input
                  type="datetime-local"
                  value={endLocal}
                  min={startLocal || undefined}
                  onChange={(event) => setEndLocal(event.target.value)}
                />
              </label>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                {locale === "en" ? `Times are in ${timezone}.` : `الأوقات بتوقيت ${timezone}.`}
              </p>
            </div>
          )}
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(event) => {
                const enabled = event.target.checked;
                setAllDay(enabled);
                if (kind === "weekly_hours") setDraft(ownerScheduleDraft(kind, readOwnerScheduleFields(kind, draft), enabled));
              }}
            />
            {locale === "en" ? "All day" : "طوال اليوم"}
          </label>
          <OwnerScheduleDraftFields kind={kind} value={draft} onChange={setDraft} locale={locale} allDay={allDay} products={products} disabled={busy} />
          <p className="text-xs text-muted-foreground">
            {locale === "en"
              ? "Saving checks the times and time zone. Nothing changes on your page until you publish."
              : "الحفظ يتحقق من الأوقات والمنطقة الزمنية. لا يتغير شيء في صفحتك حتى تنشر."}
          </p>
          {saveProblem && (
            <p className="text-sm text-muted-foreground" data-testid="schedule-save-problem">{saveProblem}</p>
          )}
          {overlapWarning && (
            <p className="text-sm text-amber-700 dark:text-amber-400" data-testid="schedule-overlap">{overlapWarning}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="touch"
              disabled={busy || !timezone.trim() || Boolean(saveProblem) || (kind === "offer" && validateOfferDraft(draft).length > 0)}
              onClick={() => void save()}
            >
              {locale === "en" ? "Save draft" : "حفظ المسودة"}
            </Button>
            {selected && (
              <Button
                type="button"
                size="touch"
                variant="outline"
                disabled={busy || scheduleIsClosed(selected.state)}
                onClick={() => void publish()}
                aria-busy={publishing}
              >
                {publishing ? <PublishingLabel locale={locale} /> : locale === "en" ? "Publish schedule" : "نشر الجدول"}
              </Button>
            )}
            <Button
              type="button"
              size="touch"
              variant="ghost"
              onClick={() => {
                setSelected(null);
                setNotice("");
                setEditorOpen(false);
              }}
            >
              {locale === "en" ? "Close editor" : "إغلاق المحرر"}
            </Button>
          </div>
          {slowPublish && <p role="status" className="text-sm">{slowPublishText(locale)}</p>}
        </div>
      </Frame>}
      <AlertDialog
        open={Boolean(cancelId)}
        onOpenChange={(open) => {
          if (!open && !busy) setCancelId("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {locale === "en"
                ? "Cancel this schedule?"
                : "هل تريد إلغاء هذا الجدول؟"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {locale === "en"
                ? "Cancellation is recorded and any pending schedule work is stopped."
                : "يُسجل الإلغاء ويتوقف أي عمل مجدول معلق."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {locale === "en" ? "Keep schedule" : "الاحتفاظ بالجدول"}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void cancel();
              }}
            >
              {locale === "en" ? "Confirm cancel" : "تأكيد الإلغاء"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}


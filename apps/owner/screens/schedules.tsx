// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/apps/shared/components/ui/dropdown-menu";
import { Badge } from "@/apps/shared/components/ui/badge";
import { ownerGet, ownerPost, ownerPut, ownerRequestErrorCode } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import { PublishingLabel, publishUnconfirmed, publishUnconfirmedText, slowPublishText, useSlowPublish } from "../publish-feedback";
import { utcToLocalInput, localInputToUtc, utcOffsetAt } from "@/apps/owner/schedule-time";
import { zoneWords } from "@/apps/shared/clock";
import type { ContextProps, Schedule } from "../types";
import { FeatureLock, lockedTier, usePlanFeatures } from "../plan-features";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerScheduleDraftFields, emptyScheduleDraft, ownerScheduleDraft, readOwnerScheduleFields, type OwnerScheduleKind } from "@/apps/owner/schedule-editor";
import { ownerScheduleSaveEnvelope } from "@/apps/owner/schedule-envelope";
import { validateOfferDraft } from "@/apps/shared/offer-fields";
import { LeaveGuard } from "../leave-guard";
import { announcementOverlap, announcementText, offerRowWords, scheduleIsClosed, scheduleKindLabel, schedulePublishOutcome, scheduleRefusalText, scheduleSaveProblem, scheduleStateLabel, scheduleWhenLabel } from "@/apps/owner/schedule-labels";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";

/** The list; lessons read from its marker whether anything in it can still be changed. */
function ScheduleList({ open, children }: { open: boolean; children: ReactNode }) {
  return open
    ? <div data-help="schedules.list" className="grid gap-3">{children}</div>
    : <div data-help="schedules.empty" className="grid gap-3">{children}</div>;
}

/** Brings a publish's result into view; React calls it when it becomes the notice's ref. */
function scrollToResult(node: HTMLParagraphElement | null) {
  node?.scrollIntoView?.({ block: "center", behavior: "smooth" });
}

export default function Schedules({ businessId, pageId, locale }: ContextProps) {
  const [items, setItems] = useState<Schedule[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Schedule | null>(null);
  // The editor stays closed until the owner picks a schedule or starts a new one, so the list shows first.
  const [editorOpen, setEditorOpen] = useState(false);
  const [kind, setKind] = useState<OwnerScheduleKind>("weekly_hours");
  const [timezone, setTimezone] = useState("Africa/Cairo");
  const [cafeZone, setCafeZone] = useState("Africa/Cairo");
  const [allDay, setAllDay] = useState(false);
  const [selectedUtcOffset, setSelectedUtcOffset] = useState("");
  // Owners pick dates and times in the page's time zone; the API gets UTC instants.
  const [startLocal, setStartLocal] = useState("");
  const [endLocal, setEndLocal] = useState("");
  const [draft, setDraft] = useState<unknown>([]);
  const [products, setProducts] = useState<Array<{ id: string; title: { en?: string; ar?: string } }>>([]);
  const [busy, setBusy] = useState(false);
  // For the lessons: what Save draft and Publish schedule last did.
  const [saveState, setSaveState] = useState("idle");
  const [publishState, setPublishState] = useState("idle");
  const [cancelState, setCancelState] = useState("idle"); // told to lessons (help/)
  const [notice, setNotice] = useState("");
  const [publishing, setPublishing] = useState(false);
  const slowPublish = useSlowPublish(publishing);
  const [formNotice, setFormNotice] = useState(""); // said beside the buttons: the top of a phone screen is out of view
  // A publish ends after the list was read again, so the screen is scrolled to what it says.
  const [showResult, setShowResult] = useState(false);
  const [cancelId, setCancelId] = useState("");
  const [draftIdempotencyKey, setDraftIdempotencyKey] = useState("");
  // Offers need a tier with them; hours and announcements are open to every tier, and cancelling always is.
  const offersTier = lockedTier(usePlanFeatures(businessId), "offers");
  const offerLocked = offersTier !== null && kind === "offer";
  async function load() {
    setLoading(true);
    setError(null);
    try {
      const result = await ownerGet<{ schedules: Schedule[]; timezone?: string }>(
        businessId,
        pageId,
        "/schedules",
      );
      setItems(result.schedules);
      setCafeZone(result.timezone || "Africa/Cairo");
      return result.schedules;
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
      if (active) setProducts(result.products);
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
    // weekly hours mean what their own zone says; dates are moments, shown on the café's clock
    const zone = schedule?.kind === "weekly_hours" ? schedule.timezone : cafeZone;
    setTimezone(zone);
    setAllDay(schedule?.allDay ?? false);
    setSelectedUtcOffset(schedule?.selectedUtcOffset ?? "");
    setStartLocal(utcToLocalInput(schedule?.startsAtUtc, zone));
    setEndLocal(utcToLocalInput(schedule?.endsAtUtc, zone));
    setDraft(schedule?.draft ?? emptyScheduleDraft(nextKind));
    setKept({
      fields: JSON.stringify([schedule?.allDay ?? false, zone, utcToLocalInput(schedule?.startsAtUtc, zone), utcToLocalInput(schedule?.endsAtUtc, zone)]),
      draft: schedule ? JSON.stringify(schedule.draft ?? emptyScheduleDraft(nextKind)) : null,
    });
    setNotice(""); setFormNotice(""); setShowResult(false);
  }
  // What the editor held when it was opened or last saved; leaving the screen with anything else asks first
  // (leave-guard.tsx). A new schedule's draft (null) is compared with the empty one of the type now chosen.
  const [kept, setKept] = useState<{ fields: string; draft: string | null }>({ fields: "", draft: null });
  const fields = JSON.stringify([allDay, timezone, startLocal, endLocal]);
  const unsaved = () => editorOpen && (fields !== kept.fields || JSON.stringify(draft) !== (kept.draft ?? JSON.stringify(emptyScheduleDraft(kind))));
  const startsAtUtc = localInputToUtc(startLocal, timezone);
  const endsAtUtc = localInputToUtc(endLocal, timezone);
  const saveProblem = scheduleSaveProblem({ kind, startsAtUtc, endsAtUtc, draft }, locale);
  const overlapWarning = kind === "announcement" ? announcementOverlap(items, { ...(selected ? { id: selected.id } : {}), startsAtUtc, endsAtUtc }, locale) : "";
  // What Save draft waits for, besides a request on its way.
  const incomplete = !timezone.trim() || Boolean(saveProblem) || (kind === "offer" && validateOfferDraft(draft).length > 0);
  async function save() {
    if (saveProblem) { setFormNotice(saveProblem); return; }
    if (kind === "offer" && validateOfferDraft(draft).length) { setFormNotice(locale === "en" ? "Fix the offer fields before saving." : "أصلح حقول العرض قبل الحفظ."); return; }
    setBusy(true);
    setNotice(""); setFormNotice(""); setShowResult(false);
    setSaveState("saving"); setPublishState("idle");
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
      setKept({ fields, draft: JSON.stringify(draft) });
      setDraftIdempotencyKey("");
      setSaveState("saved");
      setFormNotice(
        locale === "en" ? "Schedule draft saved." : "تم حفظ مسودة الجدول.",
      );
      await load();
    } catch (e) {
      setFormNotice(scheduleRefusalText(e, locale));
      setSaveState("failed");
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!selected) return;
    setBusy(true);
    setPublishing(true); setShowResult(false);
    setNotice(""); setFormNotice("");
    setPublishState("publishing");
    try {
      const result = await ownerPost<{ publication?: unknown; state?: string; pagePublished?: boolean }>(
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
      // Weekly hours answer the publication, null for a page never published; the others say whether the page is online.
      const discount = selected.kind === "offer" ? (selected.draft as { discount?: { type?: string } } | null)?.discount?.type : undefined;
      const outcome = schedulePublishOutcome({ startsLater: result?.state === "scheduled", onItems: discount === "percent" || discount === "fixed",
        pagePublished: selected.kind === "weekly_hours" ? result?.publication !== null : result?.pagePublished === true }, locale);
      setPublishState(outcome.state);
      setFormNotice(outcome.notice);
      await load();
    } catch (e) {
      // With no answer it may have been published, so that is said instead of a failure.
      setFormNotice(publishUnconfirmed(e) ? publishUnconfirmedText(locale, ownerRequestErrorCode(e) === "offline") : scheduleRefusalText(e, locale));
      setPublishState("failed");
      // The schedule may be saved as published although the page was not updated: take the list's new numbers, so that
      // tapping again is not a conflict.
      const fresh = (await load())?.find((item) => item.id === selected.id);
      if (fresh) setSelected(fresh);
    } finally {
      setBusy(false);
      setPublishing(false);
      setShowResult(true);
    }
  }
  async function cancel() {
    const schedule = items.find((item) => item.id === cancelId);
    if (!schedule) return;
    setBusy(true);
    setNotice("");
    setCancelState("saving");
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
      setCancelState("saved");
      if (selected?.id === schedule.id) setSelected(null);
      setNotice(result?.publication
        ? (locale === "en" ? "Schedule cancelled. The live page no longer shows it." : "تم إلغاء الجدول ولم يعد يظهر في الصفحة المنشورة.")
        : (locale === "en" ? "Schedule cancelled." : "تم إلغاء الجدول."));
      await load();
    } catch (e) {
      setNotice(asError(e).message);
      setCancelState("failed");
    } finally {
      setBusy(false);
    }
  }
  // The offer form's product names, in the language the owner reads.
  const offerProducts = products.map(({ id, title }) => ({ id, title: (locale === "ar" ? title.ar || title.en : title.en || title.ar) || id }));
  const draftFields = <OwnerScheduleDraftFields kind={kind} value={draft} onChange={setDraft} locale={locale} allDay={allDay} products={offerProducts} disabled={busy} />;
  // With the editor closed there are no buttons to say it beside, so it is said at the top. Never in both places.
  const topNotice = notice || (editorOpen ? "" : formNotice);
  return (
    <div data-testid="owner-main" data-page="owner-schedules">
      <LeaveGuard locale={locale} unsaved={unsaved} />
      <PageHeader
        title={labels[locale].schedules}
        data-help="tour.schedules.about"
        description={
          locale === "en"
            ? "Plan changes to your page ahead of time, so they go live on their own."
            : "خطّط لتغييرات صفحتك مسبقاً لتظهر وحدها في وقتها."
        }
        actions={
          <Button type="button" size="touch" data-quick-action="new-schedule" data-help="schedules.new" onClick={() => edit()}>
            <Plus aria-hidden="true" />
            {locale === "en" ? "New schedule" : "جدول جديد"}
          </Button>
        }
      />
      {topNotice && (
        <p ref={showResult ? scrollToResult : undefined} role="status" aria-live="polite" className="mb-3 text-sm">
          {topNotice}
        </p>
      )}
      <Frame
        title={locale === "en" ? "Scheduled updates" : "التحديثات المجدولة"}
        data-help="tour.schedules.list"
      >
        {loading ? (
          <LoadingState label={locale === "ar" ? "جارٍ تحميل الجداول" : "Loading schedules"} />
        ) : error ? (
          <ErrorState
            error={{ code: "schedules_load_failed", message: error.message }}
            onRetry={() => void load()}
          />
        ) : !items.length ? (
          <div data-help="schedules.empty"><EmptyState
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
          /></div>
        ) : (
          <ScheduleList open={items.some((item) => !scheduleIsClosed(item.state))}>
            {items.map((item) => {
              // Two offers at the same time differ only by what they are on, so the row says it.
              const offer = item.kind === "offer" ? offerRowWords(item.draft, products, locale) : null;
              const announced = item.kind === "announcement" ? announcementText(item.draft, locale) : "";
              return <div
                key={item.id}
                data-testid="schedule-row"
                className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
              >
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-sm font-medium break-words">
                    {scheduleKindLabel(item.kind, locale)}
                    {offer?.name && <>{" · "}<bdi>{offer.name}</bdi></>}
                  </p>
                  {offer?.value && <p className="text-xs text-muted-foreground">{offer.value}</p>}
                  {announced && <p className="line-clamp-2 text-xs break-words text-muted-foreground"><bdi>{announced}</bdi></p>}
                  <p className="text-xs text-muted-foreground">
                    {scheduleWhenLabel({ ...item, timezone: cafeZone }, locale)}
                  </p>
                </div>
                <Badge variant="secondary">{scheduleStateLabel(item.state, locale, item.onPage)}</Badge>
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
                      onClick={() => { setCancelState("idle"); setCancelId(item.id); }}
                    >
                      {locale === "en" ? "Cancel schedule" : "إلغاء الجدول"}
                    </Button>
                  )}
                </div>
              </div>;
            })}
          </ScheduleList>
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
        <div data-help="schedules.form" data-help-state={saveState} className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div data-help="schedules.kind" className="grid gap-1 text-sm">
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
                      disabled={Boolean(selected && selected.kind !== item) || (!selected && item === "offer" && offersTier !== null)}
                      onClick={() => {
                        setKind(item);
                        if (!selected) setDraft(emptyScheduleDraft(item));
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
          {offersTier !== null && <FeatureLock feature="offers" tier={offersTier} locale={locale} />}
          {kind !== "weekly_hours" && (
            <div data-help="schedules.times" className="grid gap-3 sm:grid-cols-2">
              {/* The offer lesson waits here for a start date. */}
              {startLocal && <span className="sr-only m-0" data-help="schedules.starts-set" />}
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
                {locale === "en" ? `Times are ${zoneWords(timezone, locale)}.` : `الأوقات ${zoneWords(timezone, locale)}.`}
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
          {kind === "offer" ? <div data-help="schedules.offer">{draftFields}</div> : draftFields}
          <p className="text-xs text-muted-foreground">
            {locale === "en"
              ? "Saving checks the times and time zone. Nothing changes on your page until you publish."
              : "الحفظ يتحقق من الأوقات والمنطقة الزمنية. لا يتغير شيء في صفحتك حتى تنشر."}
          </p>
          {/* The planned-change lessons show Next only once nothing is missing. */}
          {!incomplete && <span className="sr-only m-0" data-help="schedules.ready" />}
          {/* One block, so the lesson's "Save draft" step lights the buttons and what they answer, not the whole long form. */}
          <div data-help="schedules.actions" className="grid gap-3">
            {saveProblem && (
              <p className="text-sm text-muted-foreground" data-testid="schedule-save-problem">{saveProblem}</p>
            )}
            {overlapWarning && (
              <p className="text-sm text-amber-700 dark:text-amber-400" data-testid="schedule-overlap">{overlapWarning}</p>
            )}
            {formNotice && <p ref={showResult ? scrollToResult : undefined} role="status" aria-live="polite" className="text-sm">{formNotice}</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="touch"
                data-help="schedules.save"
                disabled={busy || incomplete || offerLocked}
                onClick={() => void save()}
              >
                {locale === "en" ? "Save draft" : "حفظ المسودة"}
              </Button>
              {selected && (
                <Button
                  type="button"
                  size="touch"
                  variant="outline"
                  data-help="schedules.publish"
                  data-help-state={publishState}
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
                  setNotice(""); setFormNotice("");
                  setEditorOpen(false);
                }}
              >
                {locale === "en" ? "Close editor" : "إغلاق المحرر"}
              </Button>
            </div>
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
              data-help="schedules.confirm"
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
      <span hidden data-help-report="schedules.confirm" data-help-state={cancelState} />
    </div>
  );
}


// Owns the owner app's plain-language schedule wording: type and state names, a row's date line, and the checks that
// stop a draft the server would refuse (no dates, no announcement text) before it is sent.
import { dateClockTime } from "@/apps/shared/clock";
import type { OwnerScheduleKind } from "@/apps/owner/schedule-editor";
import { ownerRequestErrorCode } from "@/apps/owner/api";
import type { OfferDraft } from "@/apps/shared/offer-fields";
import { isOneProductOffer } from "@/workers/phase1-foundation/src/domain/offer-kind";

type Locale = "en" | "ar";

const kindNames: Record<OwnerScheduleKind, { en: string; ar: string }> = {
  weekly_hours: { en: "Weekly hours", ar: "ساعات العمل الأسبوعية" },
  availability_override: { en: "Open or closed for dates", ar: "مفتوح أو مغلق في تواريخ" },
  announcement: { en: "Announcement", ar: "إعلان" },
  offer: { en: "Offer", ar: "عرض" },
};
const stateNames: Record<string, { en: string; ar: string }> = {
  draft: { en: "Draft", ar: "مسودة" },
  scheduled: { en: "Scheduled", ar: "مجدول" },
  active: { en: "Live", ar: "منشور" },
  cancelled: { en: "Cancelled", ar: "ملغى" },
  completed: { en: "Ended", ar: "انتهى" },
};

export function scheduleKindLabel(kind: OwnerScheduleKind, locale: Locale): string {
  return kindNames[kind]?.[locale] ?? kind;
}

/** `onPage` false: the schedule runs, but the live page does not carry it (the page was never published, or an offer
 *  saved in the page editor), so it is not called Live: it waits for a Publish. */
export function scheduleStateLabel(state: string, locale: Locale, onPage?: boolean): string {
  if (state === "active" && onPage === false) return locale === "ar" ? "في انتظار النشر" : "Waiting for Publish";
  return stateNames[state]?.[locale] ?? state;
}

/** Cancelled and ended schedules are kept as a record only: they can't be edited, published or cancelled again. */
export function scheduleIsClosed(state: string): boolean {
  return state === "cancelled" || state === "completed";
}

/** A row's second line: the date range in the schedule's own time zone, or what applies when it has no dates. */
export function scheduleWhenLabel(item: { kind: OwnerScheduleKind; timezone: string; startsAtUtc: string | null; endsAtUtc: string | null }, locale: Locale): string {
  if (item.kind === "weekly_hours") return locale === "ar" ? "كل أسبوع" : "Every week";
  if (!item.startsAtUtc || !item.endsAtUtc) return locale === "ar" ? "بلا تاريخ انتهاء" : "No end date";
  const format = (value: string) => {
    try {
      return dateClockTime(value, locale === "ar" ? "ar" : "en", { day: "numeric", month: "short" }, item.timezone);
    } catch { return value; }
  };
  return `${format(item.startsAtUtc)} – ${format(item.endsAtUtc)}`;
}

/** An announcement's words in the screen's language, else in the other; "" when it has none. */
export function announcementText(draft: unknown, locale: Locale): string {
  const message = (draft as { message?: { en?: unknown; ar?: unknown } } | null)?.message;
  return [locale === "ar" ? message?.ar : message?.en, message?.en, message?.ar].flatMap((value) => typeof value === "string" && value.trim() ? [value.trim()] : [])[0] ?? "";
}

/** What tells one planned offer from another in the list: the name the owner gave it, else its items, and what it takes
 *  off. From the offer and the menu already read; the name is "" until the menu is in, or when its items are gone. */
export function offerRowWords(draft: unknown, products: ReadonlyArray<{ id: string; title: { en?: string; ar?: string } }>, locale: Locale): { name: string; value: string } {
  const offer = (draft ?? {}) as Partial<OfferDraft>;
  const ar = locale === "ar";
  const ids = Array.isArray(offer.productIds) ? offer.productIds : [];
  const items = ids.map((id) => products.find((product) => product.id === id)?.title)
    .map((title) => (ar ? title?.ar || title?.en : title?.en || title?.ar)?.trim()).filter((name): name is string => Boolean(name));
  const more = items.length - 2;
  const listed = `${items.slice(0, 2).join(ar ? "، " : ", ")}${more > 0 ? (ar ? ` و${more} غيرها` : ` and ${more} more`) : ""}`;
  const own = (ar ? offer.titleAr : offer.title)?.trim(), other = (ar ? offer.title : offer.titleAr)?.trim();
  const { type, value } = offer.discount ?? {};
  const pounds = typeof value === "number" ? (value / 100).toFixed(2) : "";
  const taken = typeof value !== "number" ? ""
    : type === "percent" ? (ar ? `خصم ${value}%` : `${value}% off`)
      : type === "fixed" ? (ar ? `خصم ${pounds} ج.م` : `${pounds} EGP off`)
        : type !== "price" ? ""
          : isOneProductOffer({ ...offer, productIds: ids }) ? (ar ? `سعر جديد ${pounds} ج.م` : `New price ${pounds} EGP`)
            : (ar ? `مجموعة بسعر ${pounds} ج.م` : `Bundle price ${pounds} EGP`);
  return { name: own || listed || other || "", value: taken };
}

/** What Publish schedule did. `published`: guests see it now (weekly hours, or a start that is now or past). `sent`:
 *  they get it by itself at its time. `offline`: the page was never published, so it waits for the owner's first Publish.
 *  `onItems`: a percent or amount off, which shows on each of its items in the menu and not as an offer of its own, so
 *  the words say where to look. */
export function schedulePublishOutcome(input: { startsLater: boolean; pagePublished: boolean; onItems?: boolean }, locale: Locale): { state: "published" | "sent" | "offline"; notice: string } {
  const say = (en: string, ar: string) => locale === "ar" ? ar : en;
  const items = input.onItems;
  if (input.startsLater) {
    return input.pagePublished
      ? { state: "sent", notice: items ? say("Saved. When its time comes, the discount shows by itself on its items in the menu.", "تم الحفظ. يظهر الخصم من تلقاء نفسه في موعده على أصنافه في القائمة.")
        : say("Saved. It will show by itself when its time comes.", "تم الحفظ. سيظهر للعملاء من تلقاء نفسه في موعده.") }
      : { state: "offline", notice: items ? say("Saved. Once your page is published, guests see the discount on its items in the menu when its time comes.", "تم الحفظ. بعد نشر صفحتك، يرى العملاء الخصم في موعده على أصنافه في القائمة.")
        : say("Saved. Once your page is published, guests see it when its time comes.", "تم الحفظ. بعد نشر صفحتك، يظهر للعملاء في موعده.") };
  }
  return input.pagePublished
    ? { state: "published", notice: items ? say("Schedule published. Guests now see the discount on its items in the menu.", "تم نشر الجدول. يرى العملاء الخصم الآن على أصنافه في القائمة.")
      : say("Schedule published. Guests see it now.", "تم نشر الجدول. يراه العملاء الآن.") }
    : { state: "offline", notice: items ? say("Saved. Once your page is published, guests see the discount on its items in the menu.", "تم الحفظ. بعد نشر صفحتك، يرى العملاء الخصم على أصنافه في القائمة.")
      : say("Saved. Guests see it once your page is published.", "تم الحفظ. يظهر للعملاء بعد نشر صفحتك.") };
}

/** Why the draft can't be saved yet, in the owner's language, or "" when it can. Mirrors the server's save rules. */
export function scheduleSaveProblem(input: { kind: OwnerScheduleKind; startsAtUtc: string; endsAtUtc: string; draft: unknown }, locale: Locale): string {
  const ar = locale === "ar";
  const start = input.startsAtUtc.trim();
  const end = input.endsAtUtc.trim();
  if ((input.kind === "availability_override" || input.kind === "offer") && (!start || !end)) {
    return ar ? "أدخل وقتي البدء والانتهاء أولاً." : "Enter a start and an end first.";
  }
  if (input.kind !== "weekly_hours" && Boolean(start) !== Boolean(end)) {
    return ar ? "أدخل وقتي البدء والانتهاء معاً، أو اتركهما فارغين." : "Enter both a start and an end, or leave both empty.";
  }
  if (input.kind === "announcement") {
    const message = (input.draft as { message?: { en?: unknown; ar?: unknown } } | null)?.message;
    const text = [message?.en, message?.ar].some((value) => typeof value === "string" && value.trim());
    if (!text) return ar ? "اكتب نص الإعلان أولاً." : "Write the announcement text first.";
  }
  return "";
}

/** An announcement that runs at the same time as another scheduled or live one: a warning naming the other, or "".
 * The guest page shows one announcement; while both run it is the one with the later start (publication.ts orders the
 * live schedules by start), and one with no dates runs the whole time (job 7: overlaps were accepted with no word). */
export function announcementOverlap(
  items: ReadonlyArray<{ id: string; kind: OwnerScheduleKind; state: string; startsAtUtc: string | null; endsAtUtc: string | null; draft: unknown }>,
  current: { id?: string; startsAtUtc: string; endsAtUtc: string },
  locale: Locale,
): string {
  const range = (start: string | null, end: string | null): [number, number] => {
    const from = start ? Date.parse(start) : NaN, to = end ? Date.parse(end) : NaN;
    return Number.isFinite(from) && Number.isFinite(to) ? [from, to] : [-Infinity, Infinity];
  };
  const [from, to] = range(current.startsAtUtc.trim() || null, current.endsAtUtc.trim() || null);
  const other = items.find((item) => item.kind === "announcement" && item.id !== current.id && (item.state === "scheduled" || item.state === "active")
    && range(item.startsAtUtc, item.endsAtUtc)[0] < to && from < range(item.startsAtUtc, item.endsAtUtc)[1]);
  if (!other) return "";
  const text = announcementText(other.draft, locale), name = text.length > 40 ? `${text.slice(0, 39)}…` : text;
  return locale === "ar"
    ? `يتداخل هذا مع إعلان${name ? ` «${name}»` : " آخر"}. تعرض صفحتك إعلانًا واحدًا فقط، وأثناء عملهما معًا يظهر الذي يبدأ لاحقًا.`
    : `This overlaps ${name ? `“${name}”` : "another announcement"}. Your page shows one announcement, so while both run, guests see the one that starts later.`;
}

// Refusals only a schedule can get (schedule-validation in the Worker); kept here, not in the app's first download.
const refusals: Record<string, { en: string; ar: string }> = {
  invalid_availability_override: { en: "Choose Open or Closed, then save.", ar: "اختر مفتوح أو مغلق ثم احفظ." },
  invalid_all_day_schedule: { en: "With All day on, set both times to 00:00.", ar: "مع «طوال اليوم»، اجعل الوقتين 00:00." },
  invalid_local_schedule_time: { en: "With All day on, set both times to 00:00.", ar: "مع «طوال اليوم»، اجعل الوقتين 00:00." },
  timezone_offset_required: { en: "With All day on, set both times to 00:00.", ar: "مع «طوال اليوم»، اجعل الوقتين 00:00." },
  announcement_too_long: { en: "The announcement is too long. Keep it to 500 letters.", ar: "الإعلان طويل. اجعله 500 حرف على الأكثر." },
};

/** Why the server refused a save or a publish, in the owner's words; other refusals keep the app's usual message. */
export function scheduleRefusalText(error: unknown, locale: Locale): string {
  return refusals[ownerRequestErrorCode(error)]?.[locale] ?? (error instanceof Error ? error.message : "");
}

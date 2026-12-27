// Owns "Photos on your page": the open page's photos that count toward the plan's photo limit, grouped by the place
// they are used, each with "Open" to that place. It is read only when this list is opened (GET /media?counted) and it
// deletes nothing: a photo is removed where it is used. A photo kept by a place the plan locks (tier 1: products and
// offers) has no "Open"; the list says to message NexTap.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ChevronRight, Image as ImageIcon, MessageCircle } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { ErrorState, LoadingState } from "@/apps/shared/data-state";
import { arCount } from "@/apps/shared/plural";
import { ownerGet, ownerPath } from "@/apps/owner/api";
import { contactUrl } from "@/apps/owner/contact";
import { pathFor, textLink } from "@/apps/owner/ui";
import type { CountedPhoto, CountedPhotoUse } from "@/workers/phase1-foundation/src/domain/counted-photos";

type Locale = "en" | "ar";
type Words = { en: string; ar: string };
export type Group = "gallery" | "products" | "categories" | "offers" | "services" | "branches" | "payments" | "other";
/** One use of a photo: the list it goes under, where "Open" leads, and its words. */
type Place = { group: Group; order: number; to: string; name: string; place: string };

const groups: Array<[Group, Words]> = [
  ["gallery", { en: "Gallery", ar: "المعرض" }],
  ["products", { en: "Products", ar: "المنتجات" }],
  ["categories", { en: "Categories", ar: "الفئات" }],
  ["offers", { en: "Offers", ar: "العروض" }],
  ["services", { en: "Services", ar: "الخدمات" }],
  ["branches", { en: "Locations", ar: "الفروع" }],
  ["payments", { en: "Payments", ar: "الدفع" }],
  ["other", { en: "Elsewhere on your page", ar: "في مكان آخر بصفحتك" }],
];

/** The page editor's parts that hold photos: draft path, group, the screen "Open" leads to, a photo's name and place. */
const pageParts: Array<[string, Group, string, Words, Words]> = [
  ["root.gallery.", "gallery", "pages?view=photos", { en: "Gallery photo", ar: "صورة المعرض" }, { en: "Your page › Photos", ar: "صفحتك ‹ الصور" }],
  ["root.services.", "services", "pages?view=services", { en: "Service photo", ar: "صورة خدمة" }, { en: "Your page › Services", ar: "صفحتك ‹ الخدمات" }],
  ["root.branches.", "branches", "pages?view=branches", { en: "Location photo", ar: "صورة فرع" }, { en: "Your page › Locations", ar: "صفحتك ‹ الفروع" }],
  ["root.payments.", "payments", "pages?view=payments", { en: "Payment photo", ar: "صورة الدفع" }, { en: "Your page › Payments", ar: "صفحتك ‹ الدفع" }],
];

const titleIn = (title: string | null, locale: Locale) => {
  const words = title ? JSON.parse(title) as Partial<Words> : {};
  return words[locale] || words.en || words.ar || "";
};

function placeOf(use: CountedPhotoUse, locale: Locale): Place {
  const say = (words: Words) => words[locale];
  if (use.key.startsWith("catalog:category:")) {
    return { group: "categories", order: 2, to: "catalog", name: titleIn(use.title, locale) || say({ en: "Category", ar: "فئة" }), place: say({ en: "Category photo", ar: "صورة فئة" }) };
  }
  if (use.key.startsWith("catalog:")) {
    return {
      group: "products", order: use.main ? 0 : 8, to: `catalog?product=${encodeURIComponent(use.key.slice("catalog:".length))}`,
      name: titleIn(use.title, locale) || say({ en: "Product", ar: "منتج" }),
      place: say(use.main ? { en: "Product photo", ar: "صورة منتج" } : { en: "Extra or choice photo", ar: "صورة إضافية أو صورة اختيار" }),
    };
  }
  if (use.key.startsWith("offer:")) {
    return { group: "offers", order: 3, to: "pages#offers", name: say({ en: "Offer photo", ar: "صورة عرض" }), place: say({ en: "Offers", ar: "العروض" }) };
  }
  const path = use.key.split(":")[2] ?? "";
  const part = pageParts.find(([start]) => path.startsWith(start));
  if (part) return { group: part[1], order: part[1] === "gallery" ? 1 : 4, to: part[2], name: say(part[3]), place: say(part[4]) };
  return { group: "other", order: 9, to: "pages", name: say({ en: "Photo", ar: "صورة" }), place: say({ en: "Your page", ar: "صفحتك" }) };
}

export type PhotoRow = Place & { id: string; contentType: string | null; also: string[]; groups: Group[] };

/** Each counted photo once, under the place it is easiest to remove it from, naming every other place that keeps it. */
export function photoGroups(photos: CountedPhoto[], locale: Locale): Array<{ group: Group; title: string; rows: PhotoRow[] }> {
  const rows = photos.map((photo): PhotoRow => {
    const places = photo.uses.map((use) => placeOf(use, locale)).sort((a, b) => a.order - b.order);
    const first = places[0]!;
    // A product is named by its title; a page part by where it is.
    const also = places.slice(1).map((other) => other.group === "products" || other.group === "categories" ? other.name : other.place);
    return { ...first, id: photo.id, contentType: photo.contentType, also: [...new Set(also)].filter((words) => words !== first.name), groups: places.map((place) => place.group) };
  });
  return groups.map(([group, title]) => ({ group, title: title[locale], rows: rows.filter((row) => row.group === group) }))
    .filter((list) => list.rows.length > 0);
}

/** `limit` is the plan's; `fullest` is the plan page's number, the fullest page's, which may not be the open one. `closed`
 *  names the places this plan cannot open: a photo any of them keeps would still count after removing it elsewhere. */
export function PhotoList({ photos, locale, limit, fullest, closed = [], link, thumb }: {
  photos: CountedPhoto[]; locale: Locale; limit: number; fullest: number; closed?: Group[];
  link: (to: string) => string; thumb: (row: PhotoRow) => string;
}) {
  const en = locale === "en";
  const count = photos.length;
  const remove = count - limit + 1;
  const room = limit - count;
  const one = ["صورة واحدة", "صورتين", "صور", "صورة"] as const;
  const lists = photoGroups(photos, locale);
  const shut = (row: PhotoRow) => row.groups.some((group) => closed.includes(group));
  return (
    <div className="grid gap-4">
      <div className="grid gap-1 rounded-xl bg-muted p-4" data-testid="photos-summary">
        <p className="font-semibold">{remove > 0
          ? (en ? `Remove ${remove} to add a new one` : `احذف ${arCount(remove, [...one])} لتضيف صورة جديدة`)
          : (en ? `You can add ${room} more` : `يمكنك إضافة ${arCount(room, [...one])}`)}</p>
        <p className="text-sm text-muted-foreground">{en
          ? `You have ${count}, your plan holds ${limit}. Logo and cover don’t count.`
          : `لديك ${count} وخطتك تسمح بـ ${limit}. الشعار والغلاف لا يُحسبان.`}</p>
        {fullest > count && (
          <p className="text-sm font-medium">{en
            ? `Another of your pages has ${fullest}. This list is only for the page you have open.`
            : `لديك صفحة أخرى فيها ${fullest}. هذه القائمة للصفحة المفتوحة فقط.`}</p>
        )}
        {lists.some((list) => list.rows.some(shut)) && <>
          <p className="text-sm font-medium" data-testid="photos-closed">{en
            ? "Your plan cannot open some of these photos. To remove them, message NexTap."
            : "خطتك لا تتيح فتح بعض هذه الصور. لحذفها، راسل NexTap."}</p>
          <a href={contactUrl("help", locale)} target="_blank" rel="noreferrer" className={`${textLink} gap-2 font-semibold`}>
            <MessageCircle aria-hidden="true" className="size-5" />{en ? "Message NexTap" : "راسل NexTap"}
          </a>
        </>}
      </div>
      {lists.map((list) => (
        <section key={list.group} aria-label={list.title}>
          <h2 className="text-sm font-semibold text-muted-foreground">{list.title} · {list.rows.length}</h2>
          <ul className="divide-y border-b">
            {list.rows.map((row) => (
              <li key={row.id} className="flex items-center gap-3 py-2.5" data-photo={row.id}>
                <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
                  {thumb(row) ? <img src={thumb(row)} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                    : <ImageIcon aria-hidden="true" className="size-5 text-muted-foreground" />}
                </span>
                <span className="grid min-w-0 flex-1">
                  <span dir="auto" className="truncate text-start font-semibold">{row.name}</span>
                  <span className="text-xs text-muted-foreground">{row.place}</span>
                  {row.also.length > 0 && <span className="text-xs font-medium">{en ? "Also used in: " : "مستخدمة أيضًا في: "}{row.also.join(en ? ", " : "، ")}</span>}
                  {shut(row) && <span className="text-xs font-medium">{en ? "Message NexTap to remove it." : "راسل NexTap لحذفها."}</span>}
                </span>
                {!shut(row) && (
                  <Button size="touch" variant="outline" className="shrink-0" nativeButton={false} render={<Link to={link(row.to)} aria-label={en ? `Open ${row.name}` : `فتح ${row.name}`} />}>
                    {en ? "Open" : "فتح"}<ChevronRight aria-hidden="true" className="rtl:rotate-180" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function PlanPhotos({ businessId, pageId, locale, limit, fullest, closed, onBack }: {
  businessId: string; pageId: string; locale: Locale; limit: number; fullest: number; closed: Group[]; onBack: () => void;
}) {
  const en = locale === "en";
  const [read, setRead] = useState<{ pageId: string; photos?: CountedPhoto[]; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setRead(null);
    ownerGet<{ photos: CountedPhoto[] }>(businessId, pageId, "/media?counted").then(
      (answer) => { if (current) setRead({ pageId, photos: answer.photos }); },
      (error: unknown) => { if (current) setRead({ pageId, error: error instanceof Error ? error.message : "" }); },
    );
    return () => { current = false; };
  }, [businessId, pageId, attempt]);
  const thumb = (row: PhotoRow) => {
    const extension = row.contentType === "image/webp" ? "webp" : row.contentType === "image/avif" ? "avif" : "";
    return extension ? ownerPath(businessId, pageId, `/preview/media/${encodeURIComponent(row.id)}.${extension}`) : "";
  };
  const shown = read?.pageId === pageId ? read : null;
  return (
    <div data-testid="owner-main" data-page="owner-photos" className="grid gap-3">
      <button type="button" className={textLink} onClick={onBack}>
        <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
        {en ? "Plan & usage" : "الخطة والاستخدام"}
      </button>
      <h1 className="text-xl font-semibold tracking-tight">{en ? "Photos on your page" : "صور صفحتك"}</h1>
      {!shown ? <LoadingState label={en ? "Loading photos" : "جارٍ تحميل الصور"} />
        : !shown.photos ? <ErrorState error={{ code: "media_load_failed", message: shown.error ?? "" }} onRetry={() => setAttempt((value) => value + 1)} />
          : <PhotoList photos={shown.photos} locale={locale} limit={limit} fullest={fullest} closed={closed} link={(to) => pathFor(businessId, pageId, to)} thumb={thumb} />}
    </div>
  );
}

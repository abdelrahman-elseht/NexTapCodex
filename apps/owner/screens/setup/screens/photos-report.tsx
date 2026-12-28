// Owns the words the views of the "photos" screen share: its heading, what a failed save says, and what the last adding
// did and left out. Excludes the views (photos.tsx, photos-tiles.tsx).
import { Button } from "@/apps/shared/components/ui/button";
import { arCount, enCount } from "@/apps/shared/plural";
import { MAX_PHOTO_BYTES, megabytes } from "../reading-files";
import { useSetup } from "../step";
import { say, type Lang } from "./menu-model";
import { forgetLost, type Job, type JobState } from "./photos-job";
import type { Section } from "./photos-model";

export const Heading = () => {
  const { locale } = useSetup();
  return <h1 className="text-2xl font-semibold">{locale === "en" ? "Add photos of your items" : "أضف صور أصنافك"}</h1>;
};

export const problemWords = (problem: JobState["problem"], locale: Lang) => {
  if (problem === "save") return locale === "en" ? "A photo did not save. Try it again." : "لم تُحفظ إحدى الصور. أضفها مرة أخرى.";
  if (problem === "gallery-full") return locale === "en" ? "Your gallery is full, so that photo was not added to it." : "معرض الصور ممتلئ، لذا لم تُضف هذه الصورة إليه.";
  if (problem === "menu-full") return locale === "en" ? "Your menu holds as many items as it can." : "وصلت قائمتك إلى أكبر عدد من الأصناف.";
  return "";
};

/** What the last adding did and left out, a line each. */
export function ReportLines({ state, listed = false }: { state: JobState; /** The items are listed below, so nothing to press to check. */ listed?: boolean }) {
  const { locale } = useSetup();
  const { placed: put, unusable, tooBig, notPhoto, twice } = state.report;
  const placed = listed ? 0 : put;
  const en = locale === "en";
  const photos = (n: number) => arCount(n, ["صورة واحدة", "صورتين", "صور", "صورة"]);
  const lines = [
    placed && (en ? `${enCount(placed, "photo")} put on ${placed === 1 ? "its item" : "their items"}. Press a section to check.` : `وضعنا ${photos(placed)} على أصنافها. اضغط القسم للمراجعة.`),
    unusable && (en ? `${enCount(unusable, "photo")} not clear enough, so left out.` : `لم نستخدم ${photos(unusable)} لعدم وضوحها.`),
    tooBig && (en ? `${enCount(tooBig, "photo")} over ${megabytes(MAX_PHOTO_BYTES)} MB, so left out.` : `لم نستخدم ${photos(tooBig)} لأن حجمها أكبر من ${megabytes(MAX_PHOTO_BYTES)} ميجابايت.`),
    twice && (en ? `${enCount(twice, "photo")} picked twice, so added once.` : `اخترت ${photos(twice)} مرتين، فأضفناها مرة واحدة.`),
    notPhoto && (en ? `${enCount(notPhoto, "file")} not a photo, so left out.` : `تركنا ${arCount(notPhoto, ["ملفًا واحدًا", "ملفين", "ملفات", "ملفًا"])} ليست صورًا.`),
  ].filter(Boolean) as string[];
  if (!lines.length) return null;
  return <div role="status" data-report className="grid gap-1 rounded-xl bg-muted px-3 py-2 text-sm">{lines.map((line) => <p key={line}>{line}</p>)}</div>;
}

/** Photos a reload let go before they were saved: how many, and for which sections, to pick again. */
export function LostPhotos({ job, state, sections }: { job: Job; state: JobState; sections: Section[] }) {
  const { locale } = useSetup();
  const en = locale === "en";
  const entries = Object.entries(state.lost);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  if (!total) return null;
  const where = entries.map(([id, count]) => {
    const title = sections.find((section) => section.id === id)?.title;
    return title ? `${say(title, locale)} (${count})` : "";
  }).filter(Boolean).join(en ? ", " : "، ");
  return (
    <div role="status" data-lost className="flex items-center gap-2 rounded-xl border py-1 ps-3 pe-1 text-sm">
      <p className="min-w-0 flex-1 py-1 break-words">
        {en ? `${enCount(total, "photo")} ${total === 1 ? "was" : "were"} not saved. Pick ${total === 1 ? "it" : "them"} again.` : `لم تُحفظ ${arCount(total, ["صورة واحدة", "صورتان", "صور", "صورة"])}. ${total === 2 ? "اخترهما" : "اخترها"} من جديد.`}
        {where && <span className="block text-muted-foreground"><bdi>{where}</bdi></span>}
      </p>
      <Button type="button" variant="ghost" size="touch" className="shrink-0 font-semibold" onClick={() => forgetLost(job)}>{en ? "OK" : "حسنًا"}</Button>
    </div>
  );
}

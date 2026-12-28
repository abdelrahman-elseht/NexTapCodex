// Owns the lines above the Products page's bottom button while publishing and after it: what is true for guests now, with a link there.
// Also turns the publish answer, or its failure, into what is shown. Excludes sending it (index.tsx) and the busy label (../../publish-feedback.tsx).
import { Link } from "react-router-dom";
import { isOffline, publishingText, publishUnconfirmed, publishUnconfirmedText, slowPublishText, useSlowPublish } from "../../publish-feedback";
import { ownerRequestErrorCode } from "../../api";
import { ownerErrorText } from "../../error-text";
import { asError, pathFor } from "../../ui";
import type { Locale } from "./catalog-model";

/** `sent` is the saved menu that was published, as a save would send it (save-changes.tsx `content`), so later changes can be pointed out. `empty`: nothing in it is shown to guests. */
export type CatalogPublishOutcome =
  | { kind: "live" | "delayed" | "not_published"; url: string | null; sent: string; empty?: true }
  | { kind: "failed"; reason: string }
  | { kind: "unconfirmed"; lost?: true };

/** What POST /catalog/publish adds about the guest page (routes/owner-catalog.ts); it answers after the page is written. */
export type CatalogPublishAnswer = { guestPage?: "live" | "delayed" | "not_published"; publicUrl?: string | null };

export async function catalogPublishOutcome(send: () => Promise<CatalogPublishAnswer>, sent: string): Promise<CatalogPublishOutcome> {
  // With no connection nothing is sent, so it is "Not published", not "it may have been".
  if (isOffline()) return { kind: "failed", reason: ownerErrorText("offline", "") };
  try {
    const answer = await send();
    // an answer that does not say is not taken as "guests see it now"
    return { kind: answer?.guestPage ?? "delayed", url: answer?.publicUrl ?? null, sent };
  } catch (error) {
    return publishUnconfirmed(error) ? { kind: "unconfirmed", ...(ownerRequestErrorCode(error) === "offline" ? { lost: true as const } : {}) } : { kind: "failed", reason: asError(error).message };
  }
}

const linkClass = "inline-flex min-h-11 w-fit items-center font-medium underline underline-offset-4";

export function CatalogPublishStatus({ businessId, pageId, locale, publishing, outcome, newerChanges }: {
  businessId: string; pageId: string; locale: Locale; publishing: boolean; outcome: CatalogPublishOutcome | null; newerChanges: boolean;
}) {
  const slow = useSlowPublish(publishing);
  const t = (en: string, ar: string) => locale === "en" ? en : ar;
  const shown = slow || outcome !== null;
  // The live region stays in the page while empty, so a screen reader announces what appears in it (no role="status": the
  // screen's notice line above it is the one status).
  return <div aria-live="polite" data-testid="catalog-publish-status" className={shown ? "mb-3 grid gap-1 text-sm" : "sr-only"}>
    {publishing && <p className="sr-only">{publishingText(locale)}</p>}
    {slow && <p>{slowPublishText(locale)}</p>}
    {outcome?.kind === "live" && <p className="font-medium">{outcome.empty
      ? t("Published. Your menu now shows no products to customers.", "تم النشر. قائمتك الآن لا تعرض أي منتج للعملاء.")
      : t("Published. Your customers see it now.", "تم النشر. يراه عملاؤك الآن.")}</p>}
    {outcome?.kind === "delayed" && <p className="font-medium">{outcome.empty
      ? t("Published. In a few minutes your menu will show no products to customers.", "تم النشر. خلال بضع دقائق لن تعرض قائمتك أي منتج للعملاء.")
      : t("Published. Your customers may see it in a few minutes.", "تم النشر. قد يستغرق ظهوره للعملاء بضع دقائق.")}</p>}
    {outcome?.kind === "not_published" && <>
      <p className="font-medium">{t("Products saved for your page. Customers can't see them until you publish the page.", "حُفظت المنتجات لصفحتك. لن يراها العملاء حتى تنشر الصفحة.")}</p>
      <Link className={linkClass} to={pathFor(businessId, pageId, "pages")}>{t("Publish your page", "انشر الصفحة")}</Link>
    </>}
    {outcome?.kind === "failed" && <p className="text-destructive">{t(`Not published. ${outcome.reason} Customers see no change, and your saved products are safe.`, `لم يتم النشر. ${outcome.reason} لم يتغير شيء عند العملاء، ومنتجاتك المحفوظة كما هي.`)}</p>}
    {outcome?.kind === "unconfirmed" && <>
      <p>{publishUnconfirmedText(locale, outcome.lost)}</p>
      <Link className={linkClass} to={pathFor(businessId, pageId, "share")}>{t("Get your page link", "احصل على رابط صفحتك")}</Link>
    </>}
    {newerChanges && <p>{t("Your newest changes are not included. Save them, then publish again.", "آخر تعديلاتك غير مضمَّنة. احفظها ثم انشر مرة أخرى.")}</p>}
    {(outcome?.kind === "live" || outcome?.kind === "delayed") && outcome.url && <a className={linkClass} href={outcome.url} target="_blank" rel="noopener noreferrer">{t("Open the live page", "افتح الصفحة المنشورة")}</a>}
  </div>;
}

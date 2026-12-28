// Owns the whole-page publish request and turning its failures into a plain sentence plus the sections to fix.
// Excludes draft saving (use-profile-draft.ts). Publish is the only place a page is checked for completeness.
import { ownerErrorMissingFields, ownerGet, ownerPost, ownerRequestErrorCode, OwnerAccessError } from "@/apps/owner/api";
import { ApiRequestError } from "@/apps/shared/api-client";
import { asError } from "@/apps/owner/ui";
import { ownerErrorText } from "@/apps/owner/error-text";
import { isOffline, publishUnconfirmed, publishUnconfirmedText } from "@/apps/owner/publish-feedback";
import { pick, type Locale } from "./copy";
import { DomainError } from "@/workers/phase1-foundation/src/domain/errors";
import { validatePublishableProfile } from "@/workers/phase1-foundation/src/domain/profile-validation";

/** Profile fields the Worker can report as missing, mapped to the editor section that fills them. */
const sectionByField: Record<string, string> = {
  "profile-hero": "profile-hero", "contact-actions": "contact-actions", businessName: "profile-hero", logo: "profile-hero", cover: "profile-hero", location: "profile-hero", openStatus: "profile-hero", rating: "profile-hero",
  contact: "add-contact", "contact.phone": "add-contact", actions: "contact-actions", "actions.directions": "contact-actions", "actions.reviews": "contact-actions",
  services: "services", testimonials: "reviews", about: "about", gallery: "gallery",
  socialLinks: "social-links", openingHours: "opening-hours", branches: "branches", faqs: "faq",
  payments: "payment-options", vodafoneCash: "payment-options",
};

/** `unsent`: nothing was published because a change is not saved; it goes once that change is. */
export type PublishIssue = { message: string; missingSections: string[]; unsent?: boolean };

/** What the owner has to do when the page has no number to publish with (validatePublishableProfile). */
export const needNumberText = (locale: Locale) => pick(locale,
  "Before you publish, add a mobile or WhatsApp number. In Phone and links, add it and tick Calls or WhatsApp.",
  "قبل النشر، أضف رقم محمول أو واتساب. أضفه في «الأرقام والروابط» وعلّم على «المكالمات» أو «واتساب».");

/** Whether publishing would be refused for want of that number, by the same check the Worker runs. */
export function lacksNumber(model: unknown): boolean {
  try {
    validatePublishableProfile(model);
    return false;
  } catch (error) {
    return error instanceof DomainError && missingFieldsOf(error).includes("contact-actions");
  }
}

export function sectionForMissingField(field: string): string | null {
  return sectionByField[field] ?? null;
}

/** publicUrl is where the published page opens, or null when this environment has no public address. */
export function publishDraft(businessId: string, pageId: string, expectedDraftRevision: number) {
  return ownerPost<{ publicUrl?: string | null }>(businessId, pageId, "/publish", {
    expectedDraftRevision,
    operationId: crypto.randomUUID(),
    idempotencyKey: crypto.randomUUID(),
  });
}

/** A publish that stopped at one step. The catalog publishes first because the page publication reads the published catalog. */
export class PublishStepError extends Error {
  /** `sent`: the publish request itself failed, not a check before it, so without an answer it may still have worked. */
  constructor(readonly step: "catalog" | "page", readonly cause: unknown, readonly catalogPublished: boolean, readonly sent = false) {
    super(asError(cause).message);
  }
}

/** The catalog revision to publish, or null when the catalog is unchanged or the plan has no catalog. */
async function catalogRevisionToPublish(businessId: string, pageId: string): Promise<number | null> {
  let catalog: { revision: number; publishedRevision: number; products: unknown[] };
  try {
    catalog = await ownerGet<{ revision: number; publishedRevision: number; products: unknown[] }>(businessId, pageId, "/catalog");
  } catch (error) {
    // Plans without a catalog answer the catalog read with 403 or 404; there is nothing to publish then.
    if ((error instanceof ApiRequestError && (error.status === 404 || error.code === "catalog_not_entitled")) || (error instanceof OwnerAccessError && error.code === "catalog_not_entitled")) return null;
    throw error;
  }
  return catalog.products?.length && catalog.revision !== catalog.publishedRevision ? catalog.revision : null;
}

/** The page publish refuses a profile without a business name or a phone or WhatsApp number (the Worker's validatePublishableProfile,
 *  the same function). Running it on the saved draft first means a page that will be refused never publishes its catalog.
 *  Returns the refusal, or null when the page is ready or the draft could not be read (the Worker still checks at the page step). */
async function pageNotReady(businessId: string, pageId: string): Promise<DomainError | null> {
  let draft: { sections?: Array<{ kind?: string; content?: unknown }> };
  try {
    draft = await ownerGet<typeof draft>(businessId, pageId, "/draft");
  } catch {
    return null;
  }
  try {
    validatePublishableProfile(draft?.sections?.find((section) => section.kind === "profile-view")?.content);
    return null;
  } catch (error) {
    return error instanceof DomainError ? error : null;
  }
}

/** Fields the page is missing, from the Worker's answer or from the local readiness check. */
function missingFieldsOf(error: unknown): string[] {
  if (error instanceof DomainError) {
    const missing = error.details?.missing;
    return Array.isArray(missing) ? missing.filter((field): field is string => typeof field === "string") : [];
  }
  return ownerErrorMissingFields(error);
}

/** One user action: checks the page is ready, publishes the catalog when its draft changed, then the page. Stops at the first failing step. */
/** Publishes the catalog (when it has unpublished changes) and then the page; resolves to the live page address, if any. */
export async function publishEverything(businessId: string, pageId: string, expectedDraftRevision: number): Promise<string | null> {
  // With no connection nothing is sent, so it can be said plainly that nothing was published.
  if (isOffline()) throw new PublishStepError("page", new Error(ownerErrorText("offline", "")), false);
  // the two reads leave together (one Worker request, apps/owner/api-batch.ts); a page that is not ready still stops before the catalog step
  const [notReady, catalogRead] = await Promise.all([
    pageNotReady(businessId, pageId),
    catalogRevisionToPublish(businessId, pageId).then((revision) => ({ revision }), (error: unknown) => ({ error })),
  ]);
  if (notReady) throw new PublishStepError("page", notReady, false);
  if ("error" in catalogRead) throw new PublishStepError("catalog", catalogRead.error, false);
  const catalogRevision = catalogRead.revision;
  if (catalogRevision !== null) {
    try {
      await ownerPost(businessId, pageId, "/catalog/publish", { expectedRevision: catalogRevision });
    } catch (error) {
      throw new PublishStepError("catalog", error, false, true);
    }
  }
  try {
    const published = await publishDraft(businessId, pageId, expectedDraftRevision);
    return published?.publicUrl ?? null;
  } catch (error) {
    throw new PublishStepError("page", error, catalogRevision !== null, true);
  }
}

/** One plain sentence per failure; a profile that is not ready lists the sections to complete. */
export function publishIssueFrom(error: unknown, locale: Locale): PublishIssue {
  if (error instanceof PublishStepError) return publishStepIssue(error, locale);
  const code = typeof (error as { code?: unknown })?.code === "string" ? (error as { code: string }).code : "";
  if (code === "profile_view_invalid") {
    const missingSections = [...new Set(missingFieldsOf(error).map(sectionForMissingField).filter((id): id is string => Boolean(id)))];
    if (missingSections.length === 1 && missingSections[0] === "contact-actions") return { message: needNumberText(locale), missingSections };
    return {
      message: missingSections.length ? pick(locale, "Your page is not ready to publish yet. Complete the sections listed below, then publish again.", "صفحتك ليست جاهزة للنشر بعد. أكمل الأقسام المذكورة أدناه ثم انشر مرة أخرى.") : pick(locale, "Your page could not be published. Review your business details and try again.", "\u062a\u0639\u0630\u0631 \u0646\u0634\u0631 \u0635\u0641\u062d\u062a\u0643. \u0631\u0627\u062c\u0639 \u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u0646\u0634\u0627\u0637 \u0648\u062d\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062e\u0631\u0649."),
      missingSections,
    };
  }
  return { message: asError(error).message, missingSections: [] };
}

function publishStepIssue(error: PublishStepError, locale: Locale): PublishIssue {
  if (error.sent && publishUnconfirmed(error.cause)) {
    const catalogDone = error.catalogPublished ? `${pick(locale, "The catalog was published.", "نُشر الكتالوج.")} ` : "";
    return { message: `${catalogDone}${publishUnconfirmedText(locale, ownerRequestErrorCode(error.cause) === "offline")}`, missingSections: [] };
  }
  // A read before publishing that got no answer says why, and never blames the products.
  if (!error.sent && !(error.cause instanceof DomainError) && publishUnconfirmed(error.cause)) {
    return { message: `${pick(locale, "Nothing was published.", "لم يُنشر شيء.")} ${asError(error.cause).message}`, missingSections: [] };
  }
  if (error.step === "catalog") {
    return { message: pick(locale, "Nothing was published. The catalog could not be published. Check the products and try again.",
      "لم يُنشر شيء. تعذر نشر الكتالوج. تحقق من المنتجات وحاول مرة أخرى."), missingSections: [] };
  }
  const page = publishIssueFrom(error.cause, locale);
  if (!error.catalogPublished) return page;
  return { ...page, message: `${pick(locale, "The catalog was published, but the page was not.", "نُشر الكتالوج، لكن الصفحة لم تُنشر.")} ${page.message}` };
}

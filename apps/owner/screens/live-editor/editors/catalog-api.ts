// Owns catalog load and save for the live editor's product and category editors (GET and PUT /catalog).
// Excludes offers (offers-api.ts, which are schedules) and the catalog screen's own draft UI in apps/owner/screens/catalog.
import { OwnerConflictError, ownerGet, ownerPut } from "@/apps/owner/api";
import { ownerErrorText } from "@/apps/owner/error-text";
import { ApiRequestError } from "@/apps/shared/api-client";
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { saveCatalogDraftRequest, type CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { pick, type Locale } from "../copy";
import type { EditorContext } from "./photo-picker";
import { readPlanFeatures } from "../../../plan-features";

/** The plan's menu limits, when the plan could be read and has them: the setup's adding stops there. */
export type MenuLimits = { itemLimit?: number; choiceLimit?: number; answerLimit?: number };
export type CatalogState = CatalogDraft & MenuLimits & { revision: number };

// Server error codes from catalog validation, shown as bilingual text instead of raw codes.
const catalogErrorText: Record<string, (locale: Locale) => string> = {
  invalid_catalog_options: (locale) => pick(locale, "Check the options. Each option needs a name and at least one choice in the page language.", "تحقق من الخيارات. كل خيار يحتاج إلى اسم وخيار واحد على الأقل بلغة الصفحة."),
  invalid_catalog_option: (locale) => pick(locale, "Check the options. Each option needs a name and at least one choice in the page language.", "تحقق من الخيارات. كل خيار يحتاج إلى اسم وخيار واحد على الأقل بلغة الصفحة."),
  invalid_catalog_localized_text: (locale) => pick(locale, "Enter the name in the page language.", "أدخل الاسم بلغة الصفحة."),
  invalid_catalog_product: (locale) => pick(locale, "Check the product. Each product needs a unique code and name.", "تحقق من المنتج. كل منتج يحتاج إلى رمز واسم مميزين."),
  invalid_catalog_price: (locale) => pick(locale, "Enter a valid price.", "أدخل سعرًا صحيحًا."),
  invalid_catalog_description: (locale) => pick(locale, "The description must be 2000 characters or fewer.", "يجب ألا يزيد الوصف على 2000 حرف."),
  invalid_catalog_category: (locale) => pick(locale, "Check the categories. A category may have been removed.", "تحقق من الفئات. ربما تمت إزالة إحدى الفئات."),
  invalid_catalog_media: (locale) => pick(locale, "The product photo could not be used. Choose the photo again.", "تعذر استخدام صورة المنتج. اختر الصورة مرة أخرى."),
  invalid_catalog_status_labels: (locale) => pick(locale, "Check the status labels.", "تحقق من تسميات الحالة."),
  catalog_product_limit: (locale) => pick(locale, `A catalog can have up to ${CATALOG_PRODUCT_LIMIT} products.`, `يمكن أن يحتوي الكتالوج على ${CATALOG_PRODUCT_LIMIT} منتج كحد أقصى.`),
  plan_item_limit: (locale) => ownerErrorText("plan_item_limit", "", locale),
  plan_choice_limit: (locale) => ownerErrorText("plan_choice_limit", "", locale),
  plan_answer_limit: (locale) => ownerErrorText("plan_answer_limit", "", locale),
  invalid_request: (locale) => pick(locale, "Some details are not in a form the page accepts. Check the product and try again.", "بعض التفاصيل ليست بصيغة يقبلها الكتالوج. تحقق من المنتج وحاول مرة أخرى."),
};

/** withLimits: only for screens that add items or choices. The others never wait for the plan to be read. */
export function loadCatalog(ctx: EditorContext, withLimits = false): Promise<CatalogState> {
  const read = ownerGet<CatalogState>(ctx.businessId, ctx.pageId, "/catalog");
  if (!withLimits) return read;
  return Promise.all([read, readPlanFeatures(ctx.businessId)]).then(([catalog, plan]) => {
    const { itemLimit, choiceLimit, answerLimit } = plan ?? {};
    return { ...catalog, ...(itemLimit === undefined ? {} : { itemLimit }), ...(choiceLimit === undefined ? {} : { choiceLimit }), ...(answerLimit === undefined ? {} : { answerLimit }) };
  });
}

/** Saves the whole draft catalog against the revision it was read at; returns the new revision. */
export async function saveCatalog(ctx: EditorContext, current: CatalogState, next: CatalogDraft): Promise<number> {
  try {
    const result = await saveCatalogDraftRequest<{ revision: number }>((path, body) => ownerPut(ctx.businessId, ctx.pageId, path, body), current.revision, next);
    return result.revision;
  } catch (error) {
    // A 409 arrives as OwnerConflictError, which the editors read as "changed in another tab": a refusal with its own words
    // here (a plan limit) leaves as a plain error, so they show those words.
    if (error instanceof ApiRequestError || error instanceof OwnerConflictError) {
      const text = catalogErrorText[error.code];
      if (text) throw new Error(text(ctx.locale));
      if (error instanceof ApiRequestError) throw new Error(pick(ctx.locale, "The catalog could not be saved. Try again.", "تعذر حفظ الكتالوج. حاول مرة أخرى."));
    }
    throw error;
  }
}

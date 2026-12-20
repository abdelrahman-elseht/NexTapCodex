// Owns the owner app's AI onboarding routes (tiers 3 and 4): the menu reader (photos and a PDF's text into rows for the
// existing CSV importer, nothing saved) and the brand assistant (page fields for the About, buttons and service cards, templates, palettes,
// order types and the Wi-Fi quick action as suggestions checked by the page's validators, nothing applied). Excludes the pipelines (src/onboarding) and saving (the importer and page editor).
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { getBusinessEntitlements, getEntitlements } from "../domain/entitlements";
import { getBusinessTypePreset } from "../domain/profile-presentation";
import { getCatalog } from "../domain/catalog";
import { DomainError } from "../domain/errors";
import { ModelUnavailableError } from "../bot/models";
import { onboardingModelsFactory } from "../onboarding/models";
import { readMenu } from "../onboarding/menu";
import { suggestBrand } from "../onboarding/brand";
import { brandFinishSchema, finishBrand } from "../onboarding/brand-finish";
import { brandPalettes } from "../onboarding/brand-input";
import { AI_IMAGE_MAX_BYTES, AI_IMAGE_TYPES } from "../domain/ai-image-limits";
import { authorizeOwnerRoute, identifier, input, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const owner = "/owner/businesses/:businessId/pages/:pageId/onboarding";

/** Tiers 3 and 4 (AI design 2026-12-19). A plan feature once the owner app shows the assistant. */
export const AI_ONBOARDING_MIN_TIER = 3;
/** Photos are the owner's browser-made reading copies; AI_IMAGE_MAX_BYTES keeps one request inside the Worker's memory, and
 * AI_IMAGE_TYPES are the only types the decision model reads (openrouter.ts): anything else would turn every photo into "unsure". */
const image = z.object({ id: identifier, name: z.string().max(200), mimeType: z.string().max(100),
  dataBase64: z.string().max(Math.ceil(AI_IMAGE_MAX_BYTES / 3) * 4 + 4) }).strict();

async function requireAiTier(context: OwnerContext): Promise<void> {
  const { planTier } = await getBusinessEntitlements(context.env.DB, context.req.param("businessId") ?? "");
  if (Number(String(planTier ?? "T0").slice(1)) < AI_ONBOARDING_MIN_TIER) throw new DomainError("feature_not_entitled", 403, "feature_not_entitled", { feature: "aiOnboarding", requiredTier: `T${AI_ONBOARDING_MIN_TIER}` });
}

function bytesOf(base64: string, mimeType: string): ArrayBuffer {
  if (!AI_IMAGE_TYPES.includes(mimeType.toLowerCase())) throw new DomainError("unsupported_image_type", 400);
  let binary: string;
  try { binary = atob(base64); } catch { throw new DomainError("invalid_image", 400); }
  if (binary.length === 0 || binary.length > AI_IMAGE_MAX_BYTES) throw new DomainError("invalid_image", 400);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

router.post(owner + "/menu", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, z.object({ images: z.array(image).max(20).default([]), pdfText: z.string().max(60_000).optional(),
    batch: z.boolean().default(true) }).strict());
  if (!body.images.length && !body.pdfText?.trim()) return context.json({ error: "nothing_to_read" }, 400);
  const businessId = context.req.param("businessId") ?? "";
  const catalog = await getCatalog(context.env.DB, { businessId, pageId: context.req.param("pageId") ?? "" }).catch(() => null);
  const result = await readMenu(onboardingModelsFactory.make(context.env), { batch: body.batch, ...(body.pdfText ? { pdfText: body.pdfText } : {}),
    images: body.images.map((entry) => ({ id: entry.id, name: entry.name, mimeType: entry.mimeType, bytes: bytesOf(entry.dataBase64, entry.mimeType) })),
    existingItems: (catalog?.products ?? []).map((product) => ({ id: product.id, title: product.title, priceMinor: product.priceMinor, sectionIds: product.categoryIds })),
    existingSections: (catalog?.categories ?? []).map((category) => ({ id: category.id, title: category.title })),
    sections: (catalog?.categories ?? []).map((category) => category.title.ar || category.title.en || "").filter(Boolean) });
  if (!result.reviewed && body.images.length && !body.pdfText) return context.json({ error: "ai_not_configured" }, 503);
  return context.json(result);
});

/** The page's own language in the draft (`language`), "en" when the draft has none or is unreadable. */
function pageLanguageOf(content: string | null): "ar" | "en" {
  try { return (JSON.parse(content ?? "{}") as { language?: unknown }).language === "ar" ? "ar" : "en"; } catch { return "en"; }
}

/** The page row both brand steps need: its business name, plan, business type and language. 404 `page_not_found`. */
async function brandPage(context: OwnerContext) {
  const page = await context.env.DB.prepare(`SELECT b.name AS name, b.plan_tier AS planTier, p.business_type_preset_id AS presetId, s.content_json AS content
    FROM business_pages p JOIN businesses b ON b.id=p.business_id LEFT JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(context.req.param("pageId") ?? "", context.req.param("businessId") ?? "")
    .first<{ name: string; planTier: string | null; presetId: string | null; content: string | null }>();
  if (!page) throw new DomainError("page_not_found", 404);
  return page;
}

router.post(owner + "/brand", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, z.object({ images: z.array(image).max(6).default([]), texts: z.array(z.string().max(2000)).max(3).default([]),
    links: z.array(z.string().max(300)).max(10).default([]), batch: z.boolean().default(true) }).strict());
  const page = await brandPage(context);
  const palettes = await brandPalettes(context.env.DB);
  try {
    return context.json(await suggestBrand(onboardingModelsFactory.make(context.env), { businessName: page.name, pageLanguage: pageLanguageOf(page.content), batch: body.batch, links: body.links,
      preset: getBusinessTypePreset(page.presetId), cartEntitled: getEntitlements(page.planTier).cart, texts: body.texts, palettes, images: body.images.map((entry) => ({ mimeType: entry.mimeType, bytes: bytesOf(entry.dataBase64, entry.mimeType) })) }));
  } catch (error) {
    if (error instanceof ModelUnavailableError) return context.json({ error: "ai_not_configured" }, 503);
    throw error;
  }
});

/** Step 2: the owner's picks from step 1 (or their own wording, guarded) as the final page fields. Saves nothing; a refused part comes back as `rejected` with no text. */
router.post(owner + "/brand/finish", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, brandFinishSchema);
  const page = await brandPage(context);
  try {
    const result = await finishBrand(onboardingModelsFactory.make(context.env), body, { businessName: page.name, preset: getBusinessTypePreset(page.presetId),
      cartEntitled: getEntitlements(page.planTier).cart, palettes: await brandPalettes(context.env.DB) });
    return context.json(result, result.ok ? 200 : 422);
  } catch (error) {
    if (error instanceof ModelUnavailableError) return context.json({ error: "ai_not_configured" }, 503);
    throw error;
  }
});

export default router;

// Owns the owner app's AI onboarding routes (tiers 3 and 4): the menu reader (menu pages as photos, or a PDF's text, into rows with options
// for the existing CSV importer, nothing saved), the menu suggestions (add-ons per section, descriptions) and the owner's picks on them, the later
// product-photo matching against the saved catalog (services, branches and gallery too), the wizard's profile prefill (page step: name, area, phone, address and hours read from screenshots, logo and cover; nothing saved), and the brand assistant (page fields for the About, buttons and service cards, templates, palettes,
// order types and the Wi-Fi quick action as suggestions checked by the page's validators, nothing applied). The wizard's own state (name, progress) is in owner-onboarding-wizard.ts, mounted here. Excludes the pipelines (src/onboarding) and saving (the importer and page editor).
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { featureMinimumTier, getBusinessEntitlements, getEntitlements } from "../domain/entitlements";
import { getBusinessTypePreset } from "../domain/profile-presentation";
import { getCatalog } from "../domain/catalog";
import { DomainError } from "../domain/errors";
import { ModelUnavailableError } from "../bot/models";
import { onboardingModelsFactory } from "../onboarding/models";
import { usageLogMeter } from "../bot/model-config";
import { openRouterEnabled } from "../bot/openrouter";
import { keepPhotos, keptPhoto, SHA256_HEX, sha256Hex } from "../bot/kept-photos";
import { readMenu } from "../onboarding/menu";
import { buildShopBrief, shopBriefFacts, type ShopBriefFacts } from "../onboarding/shop-brief";
import { finishMenuPicks, menuFinishSchema, menuSuggestSchema, suggestMenuExtras } from "../onboarding/menu-suggest";
import { kvGroupStore } from "../onboarding/photo-groups";
import { loadPhotoTarget } from "../onboarding/photo-targets";
import { samePairs, SAME_PAIRS_MAX } from "../onboarding/photo-key-round";
import { prepTimesSchema, suggestPrepTimes } from "../onboarding/prep-times";
import { matchProductPhotos, photoTargetSchema, PHOTOS_PER_BATCH } from "../onboarding/product-photos";
import { LANGUAGE_STYLES, suggestBrand, TONES } from "../onboarding/brand";
import { prefillProfile } from "../onboarding/profile-prefill";
import wizardRoutes from "./owner-onboarding-wizard";
import { brandFinishSchema, finishBrand } from "../onboarding/brand-finish";
import { brandPalettes } from "../onboarding/brand-input";
import { AI_IMAGE_MAX_BYTES, AI_IMAGE_TYPES, AI_MENU_READ_MAX_BYTES } from "../domain/ai-image-limits";
import { authorizeOwnerRoute, identifier, input, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const owner = "/owner/businesses/:businessId/pages/:pageId/onboarding";
router.route("/", wizardRoutes);

/** Tiers 3 and 4 (AI design 2026-12-19). A plan feature once the owner app shows the assistant. */
export const AI_ONBOARDING_MIN_TIER = featureMinimumTier("aiOnboarding");
/** Photos are the owner's browser-made reading copies; AI_IMAGE_MAX_BYTES keeps one request inside the Worker's memory, and
 * AI_IMAGE_TYPES are the only types the decision model reads (openrouter.ts): anything else would turn every photo into "unsure". */
const image = z.object({ id: identifier, name: z.string().max(200), mimeType: z.string().max(100),
  dataBase64: z.string().max(Math.ceil(AI_IMAGE_MAX_BYTES / 3) * 4 + 4),
  // The menu route only: the larger copy the vision model reads (AI_MENU_READ_MAX_BYTES), while d1 gets the small dataBase64 copy; same type.
  readDataBase64: z.string().max(Math.ceil(AI_MENU_READ_MAX_BYTES / 3) * 4 + 4).optional() }).strict();

/** A menu photo: its bytes, or (sent before) only the SHA-256 of each copy, read back from the kept photos (bot/kept-photos.ts, plan item 1). */
const menuImage = image.extend({ dataBase64: image.shape.dataBase64.optional(), sha256: z.string().regex(SHA256_HEX).optional(), readSha256: z.string().regex(SHA256_HEX).optional() })
  .refine((entry) => Boolean(entry.dataBase64) || Boolean(entry.sha256), { message: "photo_bytes_or_hash" });

async function requireAiTier(context: OwnerContext): Promise<void> {
  const { planTier } = await getBusinessEntitlements(context.env.DB, context.req.param("businessId") ?? "");
  if (Number(String(planTier ?? "T0").slice(1)) < AI_ONBOARDING_MIN_TIER) throw new DomainError("feature_not_entitled", 403, "feature_not_entitled", { feature: "aiOnboarding", requiredTier: `T${AI_ONBOARDING_MIN_TIER}` });
}

/** The route's models, with the business's usage meter: each model call is one `ai.usage` log line (model, tokens, cost, time, the kind of failure), the same meter the bot uses. */
function modelsOf(context: OwnerContext, brief?: string) {
  const meter = usageLogMeter();
  meter.businessId = context.req.param("businessId") ?? "unknown";
  return onboardingModelsFactory.make(context.env, meter, brief);
}

/** The shop brief (onboarding/shop-brief.ts) of this page's draft: its name, area and service cards, the business type, the catalog's section names and what the request confirms (the brand step's tone and
 * language style, amenity ids). Rebuilt on every call, nothing stored; it goes only to the writing and reading calls of the models made with it. */
function shopBriefOf(page: { name: string; presetId: string | null; content: string | null }, sections: readonly string[], confirmed: Pick<ShopBriefFacts, "tone" | "languageStyle" | "amenities"> = {}): string {
  return buildShopBrief(shopBriefFacts(page.content, { businessName: page.name, ...(page.presetId ? { placeType: page.presetId } : {}), sections, ...confirmed }));
}
const sectionNamesOf = (catalog: Awaited<ReturnType<typeof getCatalog>>): string[] => (catalog?.categories ?? []).map((category) => category.title.ar || category.title.en || "").filter(Boolean);

/** The 503 every AI route answers when no model could answer, and the log line saying why: models off (no key, or AI_MODELS_ENABLED not "true") or a model call that failed (its kind
 * is in the `ai.usage` line just before: "http 401", "network TimeoutError"). Never the key, the headers, the photos or the model's text. */
function aiUnavailable(context: OwnerContext, route: string, error?: ModelUnavailableError) {
  console.log(JSON.stringify({ event: "ai.onboarding_unavailable", route, businessId: context.req.param("businessId") ?? "unknown", pageId: context.req.param("pageId") ?? "unknown",
    reason: openRouterEnabled(context.env) ? "model_call_failed" : "models_not_enabled", ...(error ? { model: error.model } : {}) }));
  return context.json({ error: "ai_not_configured" }, 503);
}

function bytesOf(base64: string, mimeType: string, maxBytes = AI_IMAGE_MAX_BYTES): ArrayBuffer {
  if (!AI_IMAGE_TYPES.includes(mimeType.toLowerCase())) throw new DomainError("unsupported_image_type", 400);
  let binary: string;
  try { binary = atob(base64); } catch { throw new DomainError("invalid_image", 400); }
  if (binary.length === 0 || binary.length > maxBytes) throw new DomainError("invalid_image", 400);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

router.post(owner + "/menu", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, z.object({ images: z.array(menuImage).max(20).default([]), pdfText: z.string().max(60_000).optional(),
    batch: z.boolean().default(true),
    // The brand step's tone and language style, when the owner app has them: the other-language writer follows them (default: an Egyptian café's own menu style).
    tone: z.enum(TONES).optional(), languageStyle: z.enum(LANGUAGE_STYLES).optional(),
    // The brand step's confirmed service ids (brand.ts SERVICES): named in the shop brief by their neutral words; unknown ids are ignored.
    amenities: z.array(z.string().max(30)).max(14).optional() }).strict());
  if (!body.images.length && !body.pdfText?.trim()) return context.json({ error: "nothing_to_read" }, 400);
  const businessId = context.req.param("businessId") ?? "";
  // Photos sent before come back from the kept copies; one no longer kept is asked for again (the owner app then sends every photo's bytes).
  const fresh: Array<{ sha: string; bytes: ArrayBuffer }> = [];
  const bytesFor = async (mimeType: string, data: string | undefined, sha: string | undefined, maxBytes = AI_IMAGE_MAX_BYTES): Promise<ArrayBuffer | null> => {
    if (data) { const bytes = bytesOf(data, mimeType, maxBytes); fresh.push({ sha: await sha256Hex(bytes), bytes }); return bytes; }
    if (!AI_IMAGE_TYPES.includes(mimeType.toLowerCase())) throw new DomainError("unsupported_image_type", 400);
    const kept = sha ? await keptPhoto(context.env.LOOKUP_CACHE, businessId, sha) : null;
    return kept && kept.byteLength <= maxBytes ? kept : null;
  };
  const images = await Promise.all(body.images.map(async (entry) => {
    const bytes = await bytesFor(entry.mimeType, entry.dataBase64, entry.sha256);
    const readBytes = entry.readDataBase64 || entry.readSha256 ? await bytesFor(entry.mimeType, entry.readDataBase64, entry.readSha256, AI_MENU_READ_MAX_BYTES) : undefined;
    return bytes && readBytes !== null ? { id: entry.id, name: entry.name, mimeType: entry.mimeType, bytes, ...(readBytes ? { readBytes } : {}) } : null;
  }));
  if (images.some((entry) => entry === null)) return context.json({ error: "photos_needed" }, 409);
  const keeping = keepPhotos(context.env.LOOKUP_CACHE, businessId, fresh);
  const catalog = await getCatalog(context.env.DB, { businessId, pageId: context.req.param("pageId") ?? "" }).catch(() => null);
  const page = await brandPage(context);
  const sections = sectionNamesOf(catalog);
  const brief = shopBriefOf(page, sections, { ...(body.tone ? { tone: body.tone } : {}), ...(body.languageStyle ? { languageStyle: body.languageStyle } : {}), ...(body.amenities ? { amenities: body.amenities } : {}) });
  const result = await readMenu(modelsOf(context, brief), { batch: body.batch, language: pageLanguageOf(page), ...(body.tone ? { tone: body.tone } : {}), ...(body.languageStyle ? { languageStyle: body.languageStyle } : {}), ...(body.pdfText ? { pdfText: body.pdfText } : {}),
    images: images.filter((entry): entry is NonNullable<typeof entry> => entry !== null),
    sections });
  await keeping;
  // Counts only: never a name, a description or a photo.
  if (result.written.asked) console.log(JSON.stringify({ event: "ai.menu_other_language", businessId: context.req.param("businessId") ?? "unknown", pageId: context.req.param("pageId") ?? "unknown", ...result.written }));
  if (!result.reviewed && body.images.length && !body.pdfText) return aiUnavailable(context, "/menu");
  return context.json(result);
});

/** Suggestions on the rows read (or the saved items): add-on groups per section and short descriptions, each marked suggested; nothing saved. 422 `refused` when the guard refuses the names sent. */
router.post(owner + "/menu/suggest", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, menuSuggestSchema);
  const page = await brandPage(context);
  try {
    const result = await suggestMenuExtras(modelsOf(context), body, pageLanguageOf(page));
    return context.json(result, result.refused ? 422 : 200);
  } catch (error) {
    if (error instanceof ModelUnavailableError) return aiUnavailable(context, "/menu/suggest", error);
    throw error;
  }
});

/** A "ready in" time per menu section, one closed choice each from 10 to 45 minutes, every one unsure for the owner to confirm; the section's default when the model is down. Never a 503: nothing is saved. 422 `refused` when the guard refuses the names sent. */
router.post(owner + "/menu/prep-times", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireAiTier(context);
  const result = await suggestPrepTimes(modelsOf(context), await input(context, prepTimesSchema));
  return context.json(result, result.refused ? 422 : 200);
});

/** The owner's own add-on names (validators only, no model) and own descriptions (the guard first) as groups and texts the owner app can apply. */
router.post(owner + "/menu/finish", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, menuFinishSchema);
  const page = await brandPage(context);
  try {
    const result = await finishMenuPicks(modelsOf(context), body, pageLanguageOf(page));
    return context.json(result, result.rejected.length && !result.addOns.length && !result.descriptions.length ? 422 : 200);
  } catch (error) {
    if (error instanceof ModelUnavailableError) return aiUnavailable(context, "/menu/finish", error);
    throw error;
  }
});

/** The photo step, after the catalog is saved: up to 20 reading-copy photos matched to the saved catalog (a section, or all of it), the services cards, the branches, or the gallery. Saves nothing. */
router.post(owner + "/photos", async (context) => {
  // Catalog photos are catalog edits; services, branches and gallery are page edits.
  const peek = await context.req.json().catch(() => null) as { target?: { kind?: unknown } } | null;
  const denied = await authorizeOwnerRoute(context, ["services", "branches", "gallery"].includes(String(peek?.target?.kind)) ? "page:edit" : "catalog:products_edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, z.object({ images: z.array(image).min(1).max(PHOTOS_PER_BATCH), target: photoTargetSchema.default({ kind: "catalog" }),
    /** Items the app placed in earlier batches of the same call (saved only after the last one). */ earlier: z.array(identifier).max(200).optional() }).strict());
  const target = await loadPhotoTarget(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, body.target);
  const loaded = target.kind === "catalog" && body.earlier?.length ? { ...target, earlier: body.earlier } : target;
  const scope = { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" };
  const [page, catalog] = await Promise.all([brandPage(context), getCatalog(context.env.DB, scope).catch(() => null)]);
  const result = await matchProductPhotos({ ...modelsOf(context, shopBriefOf(page, sectionNamesOf(catalog))), groupStore: kvGroupStore(context.env.LOOKUP_CACHE) }, { target: body.target, loaded,
    images: body.images.map((entry) => ({ id: entry.id, name: entry.name, mimeType: entry.mimeType, bytes: bytesOf(entry.dataBase64, entry.mimeType) })) });
  if (!result.reviewed && result.photos.every((photo) => photo.status === "unsure")) return aiUnavailable(context, "/photos");
  return context.json(result);
});

/** A more photo against its item's own photo from an earlier batch of the same call (the `confirm` results of /photos): true for a sure "same". Saves nothing. */
router.post(owner + "/photos/same", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, z.object({ pairs: z.array(z.object({ main: image, extra: image, /** The extra photo shows a drink (its /photos result's kind): the higher bar. */ drink: z.boolean().optional(),
    /** The item comes in flavours (its /photos result's anyFlavourOf): any of them is the same item. */ anyFlavourOf: z.string().max(200).optional() }).strict()).min(1).max(SAME_PAIRS_MAX) }).strict());
  const vision = modelsOf(context).vision;
  const of = (entry: z.infer<typeof image>) => ({ id: entry.id, name: entry.name, mimeType: entry.mimeType, bytes: bytesOf(entry.dataBase64, entry.mimeType) });
  const same = await samePairs(body.pairs.map((pair) => ({ main: of(pair.main), extra: of(pair.extra), drink: pair.drink === true, anyFlavourOf: pair.anyFlavourOf })), vision.sameDish && ((first, second, anyFlavourOf) => vision.sameDish!(first, second, { batch: false, anyFlavourOf })));
  return context.json({ same });
});

/** The page's own language in the draft (`language`), else the page row's, as the published page and the menu save read it (domain/page-language.ts). */
function pageLanguageOf(page: { content: string | null; stored: string | null }): "ar" | "en" {
  const stored = page.stored === "ar" ? "ar" : "en";
  try { const own = (JSON.parse(page.content ?? "{}") as { language?: unknown }).language; return own === "ar" || own === "en" ? own : stored; } catch { return stored; }
}

/** The page row both brand steps need: its business name, plan, business type and language. 404 `page_not_found`. */
async function brandPage(context: OwnerContext) {
  const page = await context.env.DB.prepare(`SELECT b.name AS name, b.plan_tier AS planTier, p.business_type_preset_id AS presetId, p.language AS stored, s.content_json AS content
    FROM business_pages p JOIN businesses b ON b.id=p.business_id LEFT JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(context.req.param("pageId") ?? "", context.req.param("businessId") ?? "")
    .first<{ name: string; planTier: string | null; presetId: string | null; stored: string | null; content: string | null }>();
  if (!page) throw new DomainError("page_not_found", 404);
  return page;
}

router.post(owner + "/brand", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, z.object({ images: z.array(image).max(6).default([]), texts: z.array(z.string().max(2000)).max(3).default([]),
    links: z.array(z.string().max(300)).max(10).default([]), batch: z.boolean().default(true),
    logoColors: z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).max(6).default([]), logo: image.optional(), arabicFirst: z.boolean().default(false) }).strict());
  const page = await brandPage(context);
  const palettes = await brandPalettes(context.env.DB);
  try {
    const catalog = await getCatalog(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }).catch(() => null);
    return context.json(await suggestBrand(modelsOf(context, shopBriefOf(page, sectionNamesOf(catalog))), { businessName: page.name, pageLanguage: pageLanguageOf(page), arabicFirst: body.arabicFirst, batch: body.batch, links: body.links,
      preset: getBusinessTypePreset(page.presetId), cartEntitled: getEntitlements(page.planTier).cart, texts: body.texts, palettes, logoColors: body.logoColors, ...(body.logo && !body.logoColors.length ? { logo: { mimeType: body.logo.mimeType, bytes: bytesOf(body.logo.dataBase64, body.logo.mimeType) } } : {}), images: body.images.map((entry) => ({ mimeType: entry.mimeType, bytes: bytesOf(entry.dataBase64, entry.mimeType) })) }));
  } catch (error) {
    if (error instanceof ModelUnavailableError) return aiUnavailable(context, "/brand", error);
    throw error;
  }
});

/** The wizard's page step: the page's name, area, phone, WhatsApp, address and hours read from social screenshots, a logo, a cover photo and pasted text, each `ok` or `unsure` with the image it came from,
 * and which photo looks like the logo and the cover. Phone and WhatsApp are always unsure. Saves nothing; 422 `{ refused: true, reason }` when the guard refuses an input. */
router.post(owner + "/profile", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  await requireAiTier(context);
  const body = await input(context, z.object({ images: z.array(image).max(6).default([]), texts: z.array(z.string().max(2000)).max(3).default([]), batch: z.boolean().default(false) }).strict());
  if (!body.images.length && !body.texts.some((text) => text.trim())) return context.json({ error: "nothing_to_read" }, 400);
  try {
    const result = await prefillProfile(modelsOf(context), { batch: body.batch, texts: body.texts,
      images: body.images.map((entry) => ({ mimeType: entry.mimeType, bytes: bytesOf(entry.dataBase64, entry.mimeType) })) });
    if (result.refused) return context.json({ refused: true, reason: result.reason }, 422);
    return context.json({ fields: result.fields, logoCandidate: result.logoCandidate, coverCandidate: result.coverCandidate, skipped: result.skipped });
  } catch (error) {
    if (error instanceof ModelUnavailableError) return aiUnavailable(context, "/profile", error);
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
    const result = await finishBrand(modelsOf(context), body, { businessName: page.name, preset: getBusinessTypePreset(page.presetId),
      cartEntitled: getEntitlements(page.planTier).cart, palettes: await brandPalettes(context.env.DB) });
    return context.json(result, result.ok ? 200 : 422);
  } catch (error) {
    if (error instanceof ModelUnavailableError) return aiUnavailable(context, "/brand/finish", error);
    throw error;
  }
});

export default router;

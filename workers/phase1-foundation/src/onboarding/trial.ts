// Owns the staff onboarding trial (staging only, staff AI check page: routes/staff-ai-check-trial.ts): one run of the whole onboarding
// on a NEW throwaway business so staff see what the AI really produced on a real published page. It reads the menu photos (menu.ts),
// runs both brand steps on the first About option, the first button, every detected service and the first template and palette
// (brand.ts, brand-finish.ts), creates the business and page with the domain's own functions (createBusiness, createPage), saves and
// publishes the catalog, merges the brand patch into the draft, sets the template and palette, and publishes the page. Every step is
// reported by name with an error code (never a message); a failed step does not hide the steps before it. A page is created only
// when there is something to put on it. It never touches an existing business. Excludes the HTML (the route), the models' wiring
// (the route builds them with a usage meter) and the product-photo, logo and cover steps (not part of the trial yet).
import type { Env } from "../env";
import { ModelUnavailableError } from "../bot/models";
import { saveCatalog } from "../domain/catalog";
import { publishCatalogArtifact } from "../domain/catalog-publication";
import { updateSection } from "../domain/drafts";
import { DomainError } from "../domain/errors";
import { getEntitlements } from "../domain/entitlements";
import { createBusiness, createPage } from "../domain/pages";
import { getBusinessTypePreset, type BusinessTypePresetId } from "../domain/profile-presentation";
import { publicPageUrl } from "../domain/public-page-url";
import { publishPage } from "../domain/publication";
import { getBusinessBrandSettings, updateBusinessBrandSettings } from "../domain/staff-brand";
import { suggestBrand, type BrandSuggestions } from "./brand";
import { brandFinishSchema, finishBrand, type BrandFinish } from "./brand-finish";
import { brandPalettes } from "./brand-input";
import { readMenu, type ImageFinding, type OnboardingImage } from "./menu";
import type { PageLanguage } from "./menu-options";
import type { OnboardingModels } from "./models";
import { catalogFromRows, type TrialCatalog } from "./trial-catalog";

export const TRIAL_PREFIX = "AI trial";
/** A trial page must publish, which needs a phone or WhatsApp number; staff can type the real one. */
export const TRIAL_PLACEHOLDER_PHONE = "+201000000000";

export type TrialStepName = "menu" | "brand" | "brand_finish" | "create" | "catalog" | "catalog_publish" | "profile" | "brand_settings" | "publish";
export interface TrialStep { step: TrialStepName; status: "ok" | "failed" | "skipped"; code?: string }
export interface TrialInput {
  actorId: string; businessName: string; presetId: BusinessTypePresetId; language: PageLanguage; phone: string;
  menuImages: OnboardingImage[]; texts: string[]; links: string[]; brandImages: Array<{ mimeType: string; bytes: ArrayBuffer }>;
  /** The logo image, if staff gave one: d1 names its colours for the template ranking (brand.ts, logo-colours.ts); the trial never saves it. */
  logo?: { mimeType: string; bytes: ArrayBuffer };
}
export interface TrialPicks { tone: string; about: boolean; cta: string | null; services: string[]; template: string | null; palette: string | null }
export interface TrialResult {
  steps: TrialStep[];
  menu: { images: ImageFinding[]; rows: number } | null;
  catalog: (Omit<TrialCatalog, "products" | "categories"> & { products: number; categories: number }) | null;
  brand: BrandSuggestions | null;
  picks: TrialPicks | null;
  finish: BrandFinish | null;
  created: { businessId: string; pageId: string; slug: string; name: string } | null;
  /** What reached the page. */
  saved: { products: number; optionGroups: number; profile: boolean; template: string | null; palette: string | null; publishedVersion: number | null };
  url: string | null;
}

/** The code a step failed with: the domain's own, or a fixed word. The message is never kept (it could name a host or a key). */
function codeOf(error: unknown): string {
  if (error instanceof DomainError) return error.code;
  return error instanceof ModelUnavailableError ? "model_unavailable" : "unexpected_error";
}

const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, "0")).join("");

export async function runOnboardingTrial(env: Env, models: OnboardingModels, input: TrialInput): Promise<TrialResult> {
  const result: TrialResult = { steps: [], menu: null, catalog: null, brand: null, picks: null, finish: null, created: null, url: null,
    saved: { products: 0, optionGroups: 0, profile: false, template: null, palette: null, publishedVersion: null } };
  const done = (step: TrialStepName, status: TrialStep["status"], code?: string) => { result.steps.push({ step, status, ...(code ? { code } : {}) }); };
  const attempt = async <T>(step: TrialStepName, work: () => Promise<T>): Promise<T | null> => {
    try { const value = await work(); done(step, "ok"); return value; } catch (error) {
      done(step, "failed", codeOf(error));
      if (codeOf(error) === "unexpected_error") console.error(JSON.stringify({ code: "ai_trial_step_failed", step, name: error instanceof Error ? error.name : "unknown" }));
      return null;
    }
  };
  const token = randomToken();
  const preset = getBusinessTypePreset(input.presetId);
  const cartEntitled = getEntitlements("T3").cart;

  // 1. the menu
  let catalog: TrialCatalog | null = null;
  if (!input.menuImages.length) done("menu", "skipped", "no_menu_photos");
  else {
    const read = await attempt("menu", async () => {
      const menu = await readMenu(models, { images: input.menuImages, sections: [], batch: false, language: input.language });
      if (!menu.reviewed) throw new ModelUnavailableError("decision");
      return menu;
    });
    if (read) {
      result.menu = { images: read.images, rows: read.rows.length };
      catalog = catalogFromRows(read.rows, input.language, token, read.addOns);
      result.catalog = { ...catalog, products: catalog.products.length, categories: catalog.categories.length };
    }
  }

  // 2 and 3. the brand: step 1, the first picks, step 2
  const palettes = await brandPalettes(env.DB);
  if (!input.texts.length && !input.brandImages.length) done("brand", "skipped", "no_brand_inputs");
  else result.brand = await attempt("brand", () => suggestBrand(models, { businessName: input.businessName, pageLanguage: input.language, batch: false, links: input.links,
    texts: input.texts, palettes, preset, cartEntitled, images: input.brandImages, ...(input.logo ? { logo: input.logo } : {}) }));
  const brand = result.brand;
  if (brand) {
    const option = brand.aboutOptions[0];
    if (brand.refused) {
      Object.assign(result.steps.find((step) => step.step === "brand")!, { status: "failed", code: "guard_refused" });
      done("brand_finish", "skipped", "guard_refused");
    } else if (!option) done("brand_finish", "skipped", "no_about_option");
    else {
      const { tone, ...about } = option;
      const services = brand.serviceOptions.filter((service) => service.source === "detected").map((service) => service.id);
      const cta = brand.ctaOptions[0]?.id ?? null, template = brand.templateIds[0] ?? null, palette = brand.paletteIds[0] ?? null;
      result.picks = { tone, about: true, cta, services, template, palette };
      try {
        result.finish = await finishBrand(models, brandFinishSchema.parse({ tone, language: brand.languageChoice, about: { option: about }, ...(cta ? { cta: { id: cta } } : {}),
          services: { ids: services, custom: [] }, detected: brand.detected.filter((service) => service.sure).map((service) => service.id), contact: brand.contact,
          ...(template ? { template } : {}), ...(palette ? { palette } : {}), batch: false }), { businessName: input.businessName, preset, cartEntitled, palettes });
        // a refusal is an answer, not an error: the parts it names (never their text) stay in `finish` for the report
        done("brand_finish", result.finish.ok ? "ok" : "failed", result.finish.ok ? undefined : "brand_rejected");
      } catch (error) { done("brand_finish", "failed", codeOf(error)); }
    }
  }
  const finish = result.finish?.ok ? result.finish : null;

  // 4. a new business and page, only when there is something to put on it
  if (!catalog?.products.length && !finish) { done("create", "skipped", "nothing_to_create"); return result; }
  const businessId = `ai-trial-${token}`, pageId = `${businessId}-page`, slug = `ai-trial-${token}`, name = `${TRIAL_PREFIX} ${input.businessName}`;
  const created = await attempt("create", async () => {
    await createBusiness(env.DB, { businessId, name, imagePlanTier: "T3", pro: true, actorId: input.actorId });
    await createPage(env.DB, { pageId, businessId, title: name, slug, language: input.language, templateId: "profile-default", actorId: input.actorId, businessTypePresetId: input.presetId,
      initialProfile: { language: input.language, direction: input.language === "ar" ? "rtl" : "ltr", businessName: input.businessName, brandName: input.businessName,
        contact: { phone: input.phone || TRIAL_PLACEHOLDER_PHONE }, about: { heading: "", body: "" }, services: [] } });
    return { businessId, pageId, slug, name };
  });
  if (!created) return result;
  result.created = created;
  const scope = { businessId, pageId };

  // 5. save: the catalog (then published), the brand patch into the draft, the template and palette
  if (catalog?.products.length) {
    const saved = await attempt("catalog", () => saveCatalog(env.DB, { ...scope, expectedRevision: 1, categories: catalog.categories, products: catalog.products, updatedAt: new Date().toISOString() }, input.language));
    if (saved) {
      const published = await attempt("catalog_publish", () => publishCatalogArtifact(env, { ...scope, expectedRevision: saved.revision, actorId: input.actorId, publishedAt: new Date().toISOString() }));
      if (published) result.saved = { ...result.saved, products: catalog.products.length, optionGroups: catalog.optionGroups };
    } else done("catalog_publish", "skipped", "catalog_not_saved");
  }
  if (finish) {
    const patched = await attempt("profile", async () => {
      const row = await env.DB.prepare(`SELECT s.content_json AS content, p.draft_revision AS revision FROM page_sections s JOIN business_pages p ON p.id = s.page_id
        WHERE s.page_id = ? AND s.section_kind = 'profile-view' AND p.business_id = ?`).bind(pageId, businessId).first<{ content: string; revision: number }>();
      if (!row) throw new DomainError("section_not_found", 404);
      await updateSection(env.DB, { ...scope, sectionKind: "profile-view", content: { ...(JSON.parse(row.content) as Record<string, unknown>), ...finish.profilePatch },
        expectedRevision: row.revision, actorId: input.actorId });
    });
    result.saved.profile = patched !== null;
    if (finish.templateId || finish.paletteId) {
      const settings = await attempt("brand_settings", async () => {
        const current = await getBusinessBrandSettings(env.DB, businessId);
        return updateBusinessBrandSettings(env.DB, { businessId, expectedRevision: current.revision, paletteId: finish.paletteId ?? current.paletteId,
          logoAssetId: current.logoAssetId, coverAssetId: current.coverAssetId, ...(finish.templateId ? { siteTemplateId: finish.templateId } : {}), actorId: input.actorId });
      });
      if (settings) result.saved = { ...result.saved, template: settings.siteTemplateId ?? "classic", palette: settings.paletteId };
    } else done("brand_settings", "skipped", "no_template_or_palette");
  } else done("profile", "skipped", "no_brand_patch");

  // 6. publish the page
  const publication = await attempt("publish", async () => {
    const row = await env.DB.prepare("SELECT draft_revision AS revision FROM business_pages WHERE id = ? AND business_id = ?").bind(pageId, businessId).first<{ revision: number }>();
    if (!row) throw new DomainError("page_not_found", 404);
    return publishPage(env, { ...scope, actorId: input.actorId, expectedDraftRevision: row.revision, operationId: crypto.randomUUID(), idempotencyKey: crypto.randomUUID() });
  });
  if (publication) {
    result.saved.publishedVersion = publication.version;
    result.url = await publicPageUrl(env, businessId, pageId) ?? `/b/${encodeURIComponent(slug)}`;
  }
  return result;
}

// Owns step 2 of the brand assistant's quick choices (owner decision 2026-12-20): the owner's picks (an About option or their own text, a
// main-button option or their own wording, ticked services and their own, optionally a template and palette) become the final page fields,
// each checked by the page's own validators. Stateless and saves nothing: the client sends back what step 1 returned for the parts it needs
// and none of it is trusted. A longer free text (a custom About, a custom service title or description, a chosen About option) first goes
// through the decision model's guard (brand.ts guardQuestion): only a confident bad answer (instructions to the AI, unrelated content)
// refuses it, and a refusal names the part and never echoes the text. A short button label is never sent to a model: it is only checked by
// the page's label rules. Owner text reaches the writer only as quoted data, after the guard. SQL safety: nothing here builds SQL.
import { z } from "zod";
import { guardVerdict, type DecisionModel } from "../bot/models";
import { ModelUnavailableError } from "../bot/models";
import { DomainError } from "../domain/errors";
import { validateProfileCtas } from "../domain/profile-cta";
import { validateProfileLabels, isPlainLabel } from "../domain/profile-labels";
import type { BusinessTypePreset, OrderModeId } from "../domain/profile-presentation";
import { validateProfileTranslations } from "../domain/profile-translations";
import { siteTemplates } from "../domain/site-templates";
import { FACT_WORDS, guardQuestion, SERVICES, TONES, withoutDeliveryApps } from "./brand";
import { aboutPatch, BRAND_TEXT_LIMITS, buildProfilePatch, CARD_SERVICES, CTA_IDS, ORDER_MODE_OF_SERVICE, passes, suggestOrderModes, type CtaId, type OrderModeSuggestion, type ProfilePatch, type ServiceCardPatch } from "./brand-patch";
import type { BrandCopy, VisionTextModel } from "./models";

const text = z.string().max(2000);
const language = z.enum(["ar", "en"]);
const aboutText = z.object({ heading: text.optional(), body: text }).strict();
const customService = z.object({ title: text, description: text, actionLabel: z.string().max(100).optional() }).strict();
export const brandFinishSchema = z.object({
  tone: z.enum(TONES),
  /** A second picked voice blended into the wording, and the owner's own lines as a sample of how they talk (setup's voice screen). */
  mix: z.enum(TONES).optional(),
  like: z.string().max(900).optional(),
  language: z.object({ primary: language, second: language.nullable(), set: z.boolean() }).strict(),
  about: z.union([
    z.object({ option: aboutText.extend({ i18n: z.object({ ar: aboutText.partial().strict(), en: aboutText.partial().strict() }).partial().strict().optional() }).strict() }).strict(),
    z.object({ custom: aboutText, polish: z.boolean().optional() }).strict(),
  ]),
  cta: z.union([
    z.object({ id: z.enum(CTA_IDS) }).strict(),
    z.object({ custom: z.object({ label: z.string().max(100), to: z.enum(["whatsapp", "call", "sms"]).optional() }).strict() }).strict(),
  ]).optional(),
  services: z.object({ ids: z.array(z.enum(CARD_SERVICES)).max(3).default([]), custom: z.array(customService).max(3).default([]) }).strict().default({ ids: [], custom: [] }),
  detected: z.array(z.string().max(30)).max(20).default([]),
  contact: z.enum(["whatsapp", "call"]).nullable().default(null),
  template: z.string().max(80).optional(),
  palette: z.string().max(80).optional(),
  batch: z.boolean().default(true),
}).strict();
export type BrandFinishBody = z.infer<typeof brandFinishSchema>;

export interface BrandFinishContext {
  businessName: string; preset: Pick<BusinessTypePreset, "fulfilmentModes">; cartEntitled: boolean;
  palettes: ReadonlyArray<{ id: string }>;
}
export type Rejection = { part: "about" | "cta" | "services" | "template" | "palette"; reason: "instructions" | "unrelated" | "not_plain_text" | "too_long" | "empty" | "invalid" | "unknown" };
export type BrandFinish =
  | { ok: false; rejected: Rejection[] }
  | { ok: true; profilePatch: ProfilePatch; needsPhoto: string[]; orderModes: OrderModeSuggestion; wifiQuickAction: boolean; templateId: string | null; paletteId: string | null; polished: boolean; unsure: string[] };

/** Plain tidy text within `max`: undefined when empty, null when over the limit or holding < > " ` \ or control characters (never trimmed: it is the owner's wording). */
function clean(value: string | undefined, max: number): string | undefined | null {
  const tidy = value?.replace(/\s+/g, " ").trim();
  if (!tidy) return undefined;
  return tidy.length > max || !isPlainLabel(tidy) ? null : tidy;
}

/** The guard on one set of owner texts in one call. Only a confident bad answer refuses; a model outage propagates (503 for the caller). */
export async function guarded(decision: DecisionModel, texts: string[]): Promise<Rejection["reason"] | null> {
  if (!texts.length) return null;
  const answers = await decision.classify({ text: texts.join("\n\n"), questions: [guardQuestion], purpose: "brand.guard" });
  const verdict = guardVerdict(guardQuestion, answers.find((answer) => answer.questionId === guardQuestion.id), "clean");
  return verdict.verdict === "refused" ? (verdict.reason === "instructions" ? "instructions" : "unrelated") : null;
}

export async function finishBrand(models: { decision: DecisionModel; vision: VisionTextModel }, body: BrandFinishBody, context: BrandFinishContext): Promise<BrandFinish> {
  const { language: lang, tone } = body;
  const primary = lang.primary, second = lang.second;
  const rejected: Rejection[] = [];
  // 1. the guard, per set of longer free text
  const aboutTexts = "option" in body.about
    ? [body.about.option.heading, body.about.option.body, ...Object.values(body.about.option.i18n ?? {}).flatMap((entry) => [entry?.heading, entry?.body])]
    : [body.about.custom.heading, body.about.custom.body];
  // the owner's sample lines are read by the writer too, so they go through the same guard call
  aboutTexts.push(body.like);
  const serviceTexts = body.services.custom.flatMap((card) => [card.title, card.description]) // a short button label is never sent to a model;
  const filled = (list: Array<string | undefined>) => list.filter((value): value is string => Boolean(value?.trim()));
  const [aboutVerdict, servicesVerdict] = await Promise.all([guarded(models.decision, filled(aboutTexts)), guarded(models.decision, filled(serviceTexts))]);
  if (aboutVerdict) rejected.push({ part: "about", reason: aboutVerdict });
  if (servicesVerdict) rejected.push({ part: "services", reason: servicesVerdict });
  if (rejected.length) return { ok: false, rejected };

  // 2. the page's own text rules: plain words, within the limits, never cut
  const check = (part: Rejection["part"], value: string | undefined, max: number): string | undefined => {
    const result = clean(value, max);
    if (result === null) rejected.push({ part, reason: (value ?? "").replace(/\s+/g, " ").trim().length > max ? "too_long" : "not_plain_text" });
    return result ?? undefined;
  };
  const limits = BRAND_TEXT_LIMITS;
  const own = "option" in body.about ? body.about.option : body.about.custom;
  const ownHeading = check("about", own.heading, limits.aboutHeading), ownBody = check("about", own.body, limits.aboutBody);
  if (!ownBody && !rejected.length) rejected.push({ part: "about", reason: "empty" });
  const otherAbout = "option" in body.about && second ? body.about.option.i18n?.[second] : undefined;
  const otherHeading = check("about", otherAbout?.heading, limits.aboutHeading), otherBody = check("about", otherAbout?.body, limits.aboutBody);
  if ("option" in body.about && Object.keys(body.about.option.i18n ?? {}).some((code) => code !== second)) rejected.push({ part: "about", reason: "invalid" });
  const customCards = body.services.custom.map((card) => ({ title: check("services", card.title, limits.serviceTitle), description: check("services", card.description, limits.serviceDescription),
    actionLabel: check("services", card.actionLabel, limits.actionLabel) }));
  if (customCards.some((card) => !card.title || !card.description) && !rejected.length) rejected.push({ part: "services", reason: "empty" });
  if (customCards.some((card) => card.actionLabel && !passes(() => validateProfileCtas({ services: [{ actionLabel: card.actionLabel }] })))) rejected.push({ part: "services", reason: "invalid" });
  let button: Pick<ProfilePatch, "labels" | "bookNow"> | undefined;
  if (body.cta && "custom" in body.cta) {
    // a short label the owner typed is used as typed: no model reads it, only the page's label rules
    const label = check("cta", body.cta.custom.label, limits.actionLabel), to = body.cta.custom.to;
    const labels = label ? { bookNow: label } : undefined, bookNow = to ? { to } : undefined;
    if (!label && !rejected.some((entry) => entry.part === "cta")) rejected.push({ part: "cta", reason: "empty" });
    if ((labels && !passes(() => validateProfileLabels({ labels }))) || (bookNow && !passes(() => validateProfileCtas({ bookNow })))) rejected.push({ part: "cta", reason: "invalid" });
    button = { ...(labels ? { labels } : {}), ...(bookNow ? { bookNow } : {}) };
  }
  const template = body.template === undefined ? null : siteTemplates.find((entry) => entry.id === body.template)?.id ?? null;
  if (body.template !== undefined && !template) rejected.push({ part: "template", reason: "unknown" });
  const palette = body.palette === undefined ? null : context.palettes.find((entry) => entry.id === body.palette)?.id ?? null;
  if (body.palette !== undefined && !palette) rejected.push({ part: "palette", reason: "unknown" });
  if (rejected.length) return { ok: false, rejected };

  // 3. the writer, only now: the owner's own About polished (their words as quoted data) and the ticked services worded in the tone
  const polish = "custom" in body.about && body.about.polish === true;
  const cards = CARD_SERVICES.filter((id) => body.services.ids.includes(id));
  const unsure: string[] = [];
  let copy: BrandCopy | null = null;
  if (polish || cards.length) {
    try {
      copy = await models.vision.writeBrandCopy({ businessName: context.businessName.slice(0, 120), tones: [tone], languages: second ? [primary, second] : [primary],
        amenities: [], ownerText: polish && ownBody ? [withoutDeliveryApps(ownBody)] : [], about: polish,
        ...(body.mix ? { mix: body.mix } : {}), ...(body.like?.trim() ? { like: withoutDeliveryApps(body.like) } : {}), services: cards.map((id) => ({ id, name: FACT_WORDS[id]! })), limits },
      { batch: body.batch });
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
    }
  }
  const toneCopy = copy?.options.find((option) => option.tone === tone) ?? null;
  const polished = polish && Boolean(aboutPatch(toneCopy, primary, second));
  if (polish && !polished) unsure.push("polish");
  if (cards.length && !toneCopy?.services?.length) unsure.push("copy");
  const about: ProfilePatch["about"] = polished ? aboutPatch(toneCopy, primary, second)
    : ownBody ? { body: ownBody, ...(ownHeading ? { heading: ownHeading } : {}), ...(second && (otherBody || otherHeading) ? { i18n: { [second]: { ...(otherHeading ? { heading: otherHeading } : {}), ...(otherBody ? { body: otherBody } : {}) } } } : {}) }
    : undefined;
  // 4. the patch, then once more through the page's validators
  const cta: CtaId | null = body.cta && "id" in body.cta ? body.cta.id : null;
  const built = buildProfilePatch({ primary, second, setLanguage: lang.set, lively: ["friendly", "playful", "youthful"].includes(tone), cta, contact: body.contact,
    copy: toneCopy, cards: toneCopy?.services?.map((entry) => entry.id) ?? [], ...(about ? { about } : {}), ...(button ? { button } : {}), otherLabels: true });
  const custom: ServiceCardPatch[] = customCards.map((card, index) => ({ id: `svc-custom-${index + 1}`, title: card.title!, image: { src: "", alt: card.title! }, description: card.description!, ...(card.actionLabel ? { actionLabel: card.actionLabel } : {}) }));
  const profilePatch: ProfilePatch = { ...built.profilePatch, ...(built.profilePatch.services || custom.length ? { services: [...(built.profilePatch.services ?? []), ...custom] } : {}) };
  try { validateProfileLabels(profilePatch); validateProfileCtas(profilePatch); validateProfileTranslations(profilePatch); } catch (error) {
    if (error instanceof DomainError) return { ok: false, rejected: [{ part: "about", reason: "invalid" }] };
    throw error;
  }
  const detected = new Set(SERVICES.map(([id]) => id).filter((id) => body.detected.includes(id)));
  const modes = [...detected].flatMap((id) => ORDER_MODE_OF_SERVICE[id] ?? []) as OrderModeId[];
  return { ok: true, profilePatch, needsPhoto: (profilePatch.services ?? []).map((service) => service.id), orderModes: suggestOrderModes(modes, context.preset, context.cartEntitled),
    wifiQuickAction: detected.has("wifi"), templateId: template, paletteId: palette, polished, unsure };
}

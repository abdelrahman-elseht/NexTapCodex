// Owns the later photo step of AI onboarding (owner decisions 2026-12-20): a batch of up to 20 reading-copy photos is matched to what the
// owner has already saved, guided by a target the owner picks (a catalog section: only its items, no section question; the whole catalog:
// the menu section first, then the item in it, as the bot does; the services cards; the branches; or the gallery: no match, only what
// the photo shows). Per photo one decision-model call of closed questions (guard, kind, quality and the item question, with the section
// question when there is no category), a second call only for the item inside a decided section. A photo is matched `auto` only when the
// item question is decided, `suggested` when the likeliest item has 0.5 confidence or more, else `none` with up to 3 candidates to tap.
// Stateless and saves nothing: the owner app uploads each photo through its normal preparePhoto/media path and attaches it in the
// catalog draft; an unmatched item simply stays without a photo, so the step can be skipped and resumed with a later batch.
// Excludes the questions' wording shared with the menu reader (menu.ts), item choice (bot/item-choice.ts) and reading the saved things (photo-targets.ts).
import { z } from "zod";
import { gate, guardVerdict, ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type ClosedQuestion, type DecisionModel } from "../bot/models";
import type { SearchItem, SearchSection } from "../bot/item-search";
import { planItemChoice, resolveItem, type ItemChoice, type ItemKit } from "../bot/item-choice";
import { sectionQuestion } from "../bot/questions";
import { imageGuardQuestion, imageKindQuestion, imageQualityQuestion, type OnboardingImage } from "./menu";
import type { LoadedTarget } from "./photo-targets";

/** What the owner is attaching photos to. `categoryId` limits a catalog batch to one section's items. */
export const photoTargetSchema = z.union([
  z.object({ kind: z.literal("catalog"), categoryId: z.string().min(1).max(100).optional() }).strict(),
  z.object({ kind: z.enum(["services", "branches", "gallery"]) }).strict(),
]);
export type PhotoTarget = z.infer<typeof photoTargetSchema>;
/** A services card or a branch the photo may belong to. */
export interface PhotoCard { id: string; title: string; description?: string }

export type PhotoStatus = "ok" | "refused" | "unsure" | "not_clear" | "too_large";
export type PhotoKind = "item" | "drink" | "place" | "menu_page" | "logo" | "other";
export interface PhotoCandidate { id: string; title: string }
/** `gallery`: for the gallery target, what the photo shows (food, place or other). */
export interface PhotoResult { imageId: string; status: PhotoStatus; kind?: PhotoKind; match: "auto" | "suggested" | "none"; itemId?: string; candidates: PhotoCandidate[]; gallery?: "food" | "place" | "other" }
export interface PhotoMatchResult { target: PhotoTarget; photos: PhotoResult[]; reviewed: boolean }

const q = (id: string, prompt: string, options: Array<[string, string]>): ClosedQuestion => ({ id, prompt, options: options.map(([option, label]) => ({ id: option, label })) });
const label = (title: Record<string, string>) => [title.ar, title.en].filter(Boolean).join(" / ");
const itemQuestion = (subject: string) => (items: readonly SearchItem[]) => q("item", `Which ${subject} does the photo show?`,
  [...items.map((item): [string, string] => [`item:${item.id}`, label(item.title)]), ["none", "none of these"]]);
const catalogKit: ItemKit = { section: (sections: readonly SearchSection[]) => sectionQuestion(sections, "photo"), item: itemQuestion("menu item") };
/** Items per question: 15 nearest by file name when the whole catalog is asked, 30 inside one section (no section question to narrow it). */
const LIMITS = { catalog: 15, category: 30, cards: 20 } as const;
export const PHOTOS_PER_BATCH = 20;

/** The photo's file name without its extension, as words, for ranking items. */
const nameText = (image: OnboardingImage) => image.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ");

function planFor(target: LoadedTarget, image: OnboardingImage): { plan: ReturnType<typeof planItemChoice>; titles: Map<string, string> } | null {
  if (target.kind === "gallery") return null;
  if (target.kind === "catalog") {
    if (!target.menu.items.length) return null;
    return { plan: planItemChoice(target.menu, nameText(image), catalogKit, { limit: target.categoryId ? LIMITS.category : LIMITS.catalog, eager: true }),
      titles: new Map(target.menu.items.map((item) => [item.id, label(item.title)])) };
  }
  if (!target.cards.length) return null;
  const items = target.cards.map((card): SearchItem => ({ id: card.id, title: { en: card.title }, priceMinor: null }));
  const described = new Map(target.cards.map((card) => [card.id, card.description ? `${card.title}: ${card.description}` : card.title]));
  const kit: ItemKit = { section: catalogKit.section, item: (list) => q("item", `Which ${target.kind === "services" ? "service" : "branch"} does the photo show?`,
    [...list.map((item): [string, string] => [`item:${item.id}`, described.get(item.id) ?? item.title.en!]), ["none", "none of these"]]) };
  return { plan: planItemChoice({ items, sections: [] }, nameText(image), kit, { limit: LIMITS.cards, eager: true }), titles: new Map(target.cards.map((card) => [card.id, card.title])) };
}

const galleryOf = (kind: PhotoKind): "food" | "place" | "other" => kind === "item" || kind === "drink" ? "food" : kind === "place" ? "place" : "other";
const decided = (answers: ClosedAnswer[], question: ClosedQuestion) => gate(question, answers.find((answer) => answer.questionId === question.id));

/** Decided: auto; the likeliest item at 0.5 or more but not decided: suggested for the owner to accept; less: none (the candidates stay to tap). */
function matchOf(choice: ItemChoice, titles: ReadonlyMap<string, string>): Pick<PhotoResult, "match" | "itemId" | "candidates"> {
  const candidate = (id: string): PhotoCandidate[] => titles.has(id) ? [{ id, title: titles.get(id)! }] : [];
  if (choice.kind === "item") return titles.has(choice.id) ? { match: "auto", itemId: choice.id, candidates: [] } : { match: "none", candidates: [] };
  if (choice.kind !== "candidates") return { match: "none", candidates: [] };
  const best = choice.best && choice.best.confidence >= 0.5 && titles.has(choice.best.id) ? choice.best.id : null;
  return { match: best ? "suggested" : "none", ...(best ? { itemId: best } : {}), candidates: choice.ids.slice(0, 3).flatMap(candidate) };
}

export async function matchProductPhotos(models: { decision: DecisionModel }, input: { images: readonly OnboardingImage[]; target: PhotoTarget; loaded: LoadedTarget }): Promise<PhotoMatchResult> {
  const photos: PhotoResult[] = [];
  let modelDown = false;
  for (const image of input.images.slice(0, PHOTOS_PER_BATCH)) {
    const planned = planFor(input.loaded, image);
    const questions = [imageGuardQuestion, imageKindQuestion, imageQualityQuestion, ...(planned?.plan.first ?? [])];
    const finish = (status: PhotoStatus, rest: Partial<PhotoResult> = {}) => photos.push({ imageId: image.id, status, match: "none", candidates: [], ...rest });
    let answers: ClosedAnswer[];
    try { answers = await models.decision.classify({ image: { bytes: image.bytes, mimeType: image.mimeType }, questions }); } catch (error) {
      if (error instanceof ImageTooLargeError) { finish("too_large"); continue; }
      // One photo's failure is that photo's `unsure` (the owner app sends it again alone); it never fails the batch.
      if (!(error instanceof ModelUnavailableError)) console.error(JSON.stringify({ code: "photo_match_failed", reason: error instanceof Error ? error.name : "unknown" }));
      modelDown = true; finish("unsure"); continue;
    }
    // Refused only when a bad guard option passed the gate. An unsure guard is still used (section 0.3, as for brand inputs): a plain food photo holds no
    // text, so live d1 answers "unclear" 0.4 to 0.7 on most of them, and the owner's own photo only ever gets a closed choice the owner confirms.
    const guard = guardVerdict(imageGuardQuestion, answers.find((answer) => answer.questionId === imageGuardQuestion.id), "clean");
    if (guard.verdict === "refused") { finish("refused"); continue; }
    const kind = decided(answers, imageKindQuestion);
    if (!kind.decided) { finish("unsure"); continue; }
    const shows = kind.optionId as PhotoKind;
    const quality = decided(answers, imageQualityQuestion);
    if (quality.decided && quality.optionId !== "clear") { finish("not_clear", { kind: shows }); continue; }
    if (input.loaded.kind === "gallery") { finish("ok", { kind: shows, gallery: galleryOf(shows) }); continue; }
    // A menu page or a logo is never an item's, a service's or a branch's photo; the owner app can offer it elsewhere.
    if (!planned || shows === "menu_page" || shows === "logo" || (input.loaded.kind === "catalog" && shows !== "item" && shows !== "drink")) { finish("ok", { kind: shows }); continue; }
    const ask = async (more: ClosedQuestion[]): Promise<ClosedAnswer[] | null> => {
      try { return await models.decision.classify({ image: { bytes: image.bytes, mimeType: image.mimeType }, questions: more }); } catch (error) {
        if (!(error instanceof ModelUnavailableError)) throw error;
        modelDown = true;
        return null;
      }
    };
    finish("ok", { kind: shows, ...matchOf(await resolveItem(planned.plan, answers, ask), planned.titles) });
  }
  return { target: input.target, photos, reviewed: !modelDown };
}

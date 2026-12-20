// Owns the later photo step of AI onboarding (owner decisions 2026-12-20): a batch of up to 20 reading-copy photos is matched to what the
// owner has already saved, guided by a target the owner picks (a catalog section: only its items, no section question; the whole catalog:
// the menu section first, then the item in it; the services cards; the branches; or the gallery: no match, only what the photo shows).
// Per photo, call 1 asks guard, kind, quality and the top question of the section's tree of small questions (photo-groups.ts: the items grouped by
// what the dish looks like, never more than 6 choices in one question); the later levels are asked one call each inside the picked group
// (photo-tree.ts, which also holds the check and the description fallback). A photo is matched `auto` only when every level is decided and, for an item among
// look-alikes, one more d1 question ("does the photo show <its look>?") says yes; GLM describes the photo only as the last resort (that question unsure, or a level
// undecided between 2 to 3 look-alikes). Otherwise `suggested` when the likeliest item has 0.5 confidence or more, else `none`, with up to 3 candidates to tap.
// After the whole batch is matched, photo-assign.ts gives each item at most one photo (the stronger match wins; an item already holding a photo in the draft is
// never filled automatically). The items' visual descriptions (photo-groups.ts) are in the labels d1 reads. The file name is never used: real files are named IMG_1234.
// Stateless and saves nothing: the owner app uploads each photo through its normal preparePhoto/media path and attaches it in the catalog draft; an
// unmatched item simply stays without a photo, so the step can be skipped and resumed with a later batch.
// Excludes the questions' wording shared with the menu reader (menu.ts) and reading the saved things (photo-targets.ts).
import { z } from "zod";
import { gate, guardVerdict, ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type ClosedQuestion, type DecisionModel } from "../bot/models";
import type { SearchItem } from "../bot/item-search";
import { itemsOfSection } from "../bot/item-choice";
import { sectionOptionId, sectionQuestion, SECTION_NONE, SECTION_UNCLEAR } from "../bot/questions";
import { imageGuardQuestion, imageKindQuestion, imageQualityQuestion, type OnboardingImage } from "./menu";
import type { VisionTextModel } from "./models";
import { groupSection, MAX_OPTIONS, type GroupItem } from "./photo-groups";
import { assignBatch, type Claim } from "./photo-assign";
import { levelQuestion, resolveTree, verifyItem, type TreeAsk, type TreeOutcome } from "./photo-tree";
import type { ItemNotes, LoadedTarget } from "./photo-targets";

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

const label = (title: Record<string, string>) => [title.ar, title.en].filter(Boolean).join(" / ");
const SECTIONS_PER_QUESTION = 40;
export const PHOTOS_PER_BATCH = 20;

/** What a photo is matched against: one flat list of things (a section's items, the services cards or the branches), grouped into a tree of small questions; the whole catalog asks the section first. */
interface Plan { subject: string; things: GroupItem[]; titles: Map<string, string>; sections?: { question: ClosedQuestion; things: (sectionId: string) => GroupItem[] } }
type Notes = ItemNotes | undefined;
const itemOf = (notes: Notes, section: string | undefined) => (item: SearchItem): GroupItem => {
  const about = notes?.get(item.id)?.about;
  return { id: item.id, label: label(item.title), en: item.title.en, ar: item.title.ar, ...(about ? { about } : {}), ...(section ? { section } : {}) };
};

function planFor(target: LoadedTarget): Plan | null {
  if (target.kind === "gallery") return null;
  if (target.kind === "catalog") {
    const { menu } = target;
    if (!menu.items.length) return null;
    const titles = new Map(menu.items.map((item) => [item.id, label(item.title)]));
    if (target.categoryId) return { subject: "menu item", things: menu.items.map(itemOf(target.notes, target.sectionTitle)), titles };
    const sections = menu.sections.filter((section) => itemsOfSection(menu, section.id).length > 0).slice(0, SECTIONS_PER_QUESTION);
    // A small catalog (or one section) is one tree; the section question only narrows a catalog that needs it.
    if (sections.length < 2 || menu.items.length <= MAX_OPTIONS) return { subject: "menu item", things: menu.items.map(itemOf(target.notes, undefined)), titles };
    const titleOf = (id: string) => { const title = sections.find((section) => section.id === id)?.title; return title?.en ?? title?.ar; };
    return { subject: "menu item", things: [], titles, sections: { question: sectionQuestion(sections, "photo"), things: (id) => itemsOfSection(menu, id).map(itemOf(target.notes, titleOf(id))) } };
  }
  if (!target.cards.length) return null;
  const things = target.cards.map((card): GroupItem => ({ id: card.id, en: card.title, label: card.description ? `${card.title}: ${card.description}` : card.title }));
  return { subject: target.kind === "services" ? "service" : "branch", things, titles: new Map(target.cards.map((card) => [card.id, card.title])) };
}

const galleryOf = (kind: PhotoKind): "food" | "place" | "other" => kind === "item" || kind === "drink" ? "food" : kind === "place" ? "place" : "other";
const decided = (answers: ClosedAnswer[], question: ClosedQuestion) => gate(question, answers.find((answer) => answer.questionId === question.id));

/** What the walk found as a claim on ids: decided (and, among look-alikes, confirmed by the d1 check): auto (its look-alikes ride along as the alternatives the owner can change to); decided but unconfirmed: the item first, then its look-alikes, as a suggestion;
 * the check said no: the next candidates first; the likeliest item at 0.5 or more but not decided: suggested; less: none (the candidates stay to tap). */
async function claimOf(outcome: TreeOutcome, titles: ReadonlyMap<string, string>, looks: ReadonlyMap<string, string>, ask: TreeAsk): Promise<Claim> {
  const known = (ids: readonly string[]) => ids.filter((id) => titles.has(id));
  if (outcome.kind === "item") {
    if (!titles.has(outcome.id)) return { match: "none", candidates: [], confidence: 0 };
    const verdict = outcome.lookalike || outcome.viaDescription
      ? await verifyItem({ id: outcome.id, look: looks.get(outcome.id) ?? titles.get(outcome.id)!, viaDescription: outcome.viaDescription, others: known(outcome.others) }, (id) => `${titles.get(id)}${looks.has(id) ? `: ${looks.get(id)}` : ""}`, ask) : "confirmed";
    const others = known(outcome.others);
    if (verdict === "confirmed") return { match: "auto", itemId: outcome.id, candidates: [outcome.id, ...others].slice(0, 3), confidence: outcome.confidence };
    if (verdict === "rejected") return others.length ? { match: "suggested", itemId: others[0], candidates: [...others, outcome.id].slice(0, 3), confidence: outcome.confidence / 2 } : { match: "none", candidates: [outcome.id], confidence: 0 };
    return { match: "suggested", itemId: outcome.id, candidates: [outcome.id, ...others].slice(0, 3), confidence: outcome.confidence / 2 };
  }
  if (outcome.kind !== "suggest") return { match: "none", candidates: [], confidence: 0 };
  const best = outcome.best && outcome.best.confidence >= 0.5 && titles.has(outcome.best.id) ? outcome.best : null;
  const candidates = known([...(best ? [best.id] : []), ...outcome.ids]).filter((id, index, all) => all.indexOf(id) === index).slice(0, 3);
  return best ? { match: "suggested", itemId: best.id, candidates, confidence: best.confidence } : { match: "none", candidates, confidence: 0 };
}

export type PhotoModels = { decision: DecisionModel; vision?: Pick<VisionTextModel, "groupMenuItems" | "describeMenuItems" | "describePhoto"> | undefined };

export async function matchProductPhotos(models: PhotoModels, input: { images: readonly OnboardingImage[]; target: PhotoTarget; loaded: LoadedTarget }): Promise<PhotoMatchResult> {
  const photos: PhotoResult[] = [];
  let modelDown = false;
  const plan = planFor(input.loaded);
  // The tree is built once per section (and cached by its items), before the first photo that needs it.
  // Only menu items get written looks (a service card or a branch is not a dish).
  const forItems = plan?.subject === "menu item" ? models.vision : models.vision?.groupMenuItems ? { groupMenuItems: models.vision.groupMenuItems.bind(models.vision) } : undefined;
  const trees = new Map<string, ReturnType<typeof groupSection>>();
  const treeOf = (key: string, things: GroupItem[]) => { if (!trees.has(key)) trees.set(key, groupSection(things, forItems)); return trees.get(key)!; };
  const root = plan && !plan.sections ? await treeOf("all", plan.things) : null;
  const rootTree = root?.tree ?? null;
  // Matched photos wait for the batch's assignment (one photo per item) before they are final.
  const pending: Array<{ index: number; claim: Claim }> = [];
  for (const image of input.images.slice(0, PHOTOS_PER_BATCH)) {
    const rootQuestion = plan?.sections?.question ?? (plan && rootTree ? levelQuestion(rootTree, plan.subject) : null);
    const questions = [imageGuardQuestion, imageKindQuestion, imageQualityQuestion, ...(rootQuestion ? [rootQuestion] : [])];
    const finish = (status: PhotoStatus, rest: Partial<PhotoResult> = {}) => photos.push({ imageId: image.id, status, match: "none", candidates: [], ...rest });
    const send = (more: ClosedQuestion[]) => models.decision.classify({ image: { bytes: image.bytes, mimeType: image.mimeType }, questions: more });
    let answers: ClosedAnswer[];
    try { answers = await send(questions); } catch (error) {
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
    if (!plan || !rootQuestion || shows === "menu_page" || shows === "logo" || (input.loaded.kind === "catalog" && shows !== "item" && shows !== "drink")) { finish("ok", { kind: shows }); continue; }
    try {
      // A call that finds the model down is that photo's `unsure` match: it stays unmatched and the batch goes on.
      const down = () => { modelDown = true; return null; };
      const photoAsk = async (more: ClosedQuestion[]) => { try { return await send(more); } catch (error) { if (error instanceof ModelUnavailableError) return down(); throw error; } };
      // The description is the vision model's, read once per photo; its failure only means no fallback (never the decision model being down).
      const describe = models.vision?.describePhoto;
      let described: Promise<string | null> | undefined;
      const ask = { photo: photoAsk,
        ...(describe ? { description: () => described ??= describe.call(models.vision, { bytes: image.bytes, mimeType: image.mimeType }, { batch: false }).catch(() => null) } : {}),
        text: async (text: string, more: ClosedQuestion[]) => { try { return await models.decision.classify({ text, questions: more }); } catch (error) { if (error instanceof ModelUnavailableError) return null; throw error; } } };
      let tree = rootTree, looks: ReadonlyMap<string, string> = root?.looks ?? new Map(), question = rootQuestion, answer = answers.find((entry) => entry.questionId === rootQuestion.id);
      if (plan.sections) {
        const section = gate(rootQuestion, answer);
        const sectionId = section.decided && section.optionId !== SECTION_NONE && section.optionId !== SECTION_UNCLEAR ? section.optionId.slice(sectionOptionId("").length) : null;
        const things = sectionId ? plan.sections.things(sectionId) : [];
        if (!things.length) { finish("ok", { kind: shows }); continue; }
        const grouped = await treeOf(`section:${sectionId}`, things);
        tree = grouped.tree; looks = grouped.looks;
        question = levelQuestion(tree, plan.subject);
        const second = await photoAsk([question]);
        if (!second) { finish("ok", { kind: shows }); continue; }
        answer = second.find((entry) => entry.questionId === question.id);
      }
      const outcome = await resolveTree(tree!, question, answer, ask, plan.subject);
      const claim = await claimOf(outcome, plan.titles, looks, ask);
      finish("ok", { kind: shows });
      pending.push({ index: photos.length - 1, claim });
    } catch (error) {
      console.error(JSON.stringify({ code: "photo_match_failed", reason: error instanceof Error ? error.name : "unknown" }));
      finish("unsure");
    }
  }
  // One photo per item: the stronger match wins, the loser falls back to its next candidate (suggested) or none; items that already hold a photo are never filled automatically.
  const taken = input.loaded.kind === "catalog" ? input.loaded.notes : undefined;
  const assigned = assignBatch(pending.map((entry) => entry.claim), new Set([...(taken ?? [])].flatMap(([id, note]) => note.taken ? [id] : [])));
  pending.forEach((entry, position) => {
    const final = assigned[position]!, titles = plan!.titles;
    photos[entry.index] = { ...photos[entry.index]!, match: final.match, ...(final.itemId ? { itemId: final.itemId } : {}),
      candidates: final.candidates.filter((id) => id !== final.itemId || final.match !== "auto").flatMap((id) => titles.has(id) ? [{ id, title: titles.get(id)! }] : []) };
  });
  return { target: input.target, photos, reviewed: !modelDown };
}

// Owns the later photo step of AI onboarding (owner decisions 2026-12-20): a batch of up to 20 reading-copy photos is matched to what the
// owner has already saved, guided by a target the owner picks (a catalog section: only its items, matched by two looks over their names, photo-flat.ts, and none of the walk below; the whole catalog:
// the menu section first, then the item in it; the services cards; the branches; or the gallery: no match, only what the photo shows).
// Per photo, call 1 asks guard, kind, quality and the top question of the section's tree of small questions (photo-groups.ts: the items grouped by shared words of
// their names, never more than 6 choices in one question); the later levels are asked one call each inside the picked group (photo-tree.ts, which also holds the description
// fallback). A photo is `auto` only when every level is decided (each level gated; inside a group tighter); GLM describes the photo only as the last resort (a level undecided between 2 to 3
// look-alikes). Otherwise `suggested` when the likeliest item has 0.5 confidence or more, else `none`, with up to 3 candidates to tap.
// After the whole batch is matched, an ELIMINATION ROUND (no new model) goes back to the photos that stayed undecided inside a group: the items of that group that no photo has
// taken (confident autos of this batch, items that already hold a photo in the draft) are asked again alone, one call per photo at most (1 left: that item or "none of these", only for one
// undecided photo; 2 to 4 left: the leaf question over those); an answer there is only a suggestion. A SECOND OPINION then goes to the vision model (GLM, a different model, so independent evidence)
// for the photos still undecided (the likeliest item at 0.5 or more but below the gate, or an elimination answer): the same closed choice (their 2 to 4 candidates and "none"); the photo becomes `auto`
// only when GLM picks the same item and is confident, otherwise it stays `suggested`; decided photos and clear rejections are never asked. Then photo-assign.ts gives each item one main photo (the stronger match wins); a photo decided for an item that already has
// one stays `auto` with reason "extra_photo", a more photo for that item, but only when the vision model confirms it shows the same item as that item's own photo of this batch
// (`checkMorePhotos`, otherwise it is suggested); an item already holding a photo in the draft never gets a new main photo.
// The file name is never used: real files are named IMG_1234.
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
import { groupSection, leaves, MAX_OPTIONS, type GroupItem, type GroupStore, type PhotoNode } from "./photo-groups";
import { assignBatch, type Claim } from "./photo-assign";
import { eliminationQuestion, levelQuestion, resolveTree, type TreeOutcome } from "./photo-tree";
import type { LoadedTarget } from "./photo-targets";
import { sectionKeys, type LookalikeSet } from "./photo-keys";
import { flavourRound, flavoursOf } from "./photo-flavours";
import { checkMorePhotos, lookalikeRound, narrowedPick, SECOND_MIN_NARROWED, type RoundEntry } from "./photo-key-round";
import { finishFlat, lookOne, type FlatResult } from "./photo-flat";

/** What the owner is attaching photos to. `categoryId` limits a catalog batch to one section's items. */
export const photoTargetSchema = z.union([
  z.object({ kind: z.literal("catalog"), categoryId: z.string().min(1).max(100).optional(), /** With `categoryId`: the items these photos are expected to show, tried first (the setup's part of a big section). */ itemIds: z.array(z.string().min(1).max(100)).max(500).optional() }).strict(),
  z.object({ kind: z.enum(["services", "branches", "gallery"]) }).strict(),
]);
export type PhotoTarget = z.infer<typeof photoTargetSchema>;
/** A services card or a branch the photo may belong to. */
export interface PhotoCard { id: string; title: string; description?: string }

export type PhotoStatus = "ok" | "refused" | "unsure" | "not_clear" | "too_large";
export type PhotoKind = "item" | "drink" | "place" | "menu_page" | "logo" | "other";
export interface PhotoCandidate { id: string; title: string }
/** `gallery`: for the gallery target, what the photo shows (food, place or other). */
export interface PhotoResult { imageId: string; status: PhotoStatus; kind?: PhotoKind; match: "auto" | "suggested" | "none"; itemId?: string; candidates: PhotoCandidate[]; gallery?: "food" | "place" | "other"; /** `extra_photo`: for an item that already has a photo: with `auto`, added as a more photo; with `suggested`, to add or skip. `group`: for a suggestion, the dish group it points into (the owner app lists suggestions by it). */ reason?: "extra_photo"; group?: string; /** A more photo for an item the owner app placed earlier in the same call: the app checks it against that photo (POST photos/same). */ confirm?: true;
  /** For an item with a flavour or colour choice: the choice (its place in the group) d1 decided the photo shows; the owner app puts the photo on that choice too. */ choice?: number;
  /** One-category uploads: the flavour d1 found likeliest for the photo's item, pre-selected for the owner to confirm (never saved by itself). */ flavourGuess?: number }
export interface PhotoMatchResult { target: PhotoTarget; photos: PhotoResult[]; reviewed: boolean }

const label = (title: Record<string, string>) => [title.ar, title.en].filter(Boolean).join(" / ");
const SECTIONS_PER_QUESTION = 40;
export const PHOTOS_PER_BATCH = 20;
/** Photos of one batch matched at the same time. */
const CONCURRENCY = 5;

/** What a photo is matched against: one flat list of things (a section's items, the services cards or the branches), grouped into a tree of small questions; the whole catalog asks the section first. */
interface Plan { subject: string; things: GroupItem[]; titles: Map<string, string>; /** The second opinion's option text: the name and, when the menu has one, its description. */ choices?: Map<string, string>; sections?: { question: ClosedQuestion; things: (sectionId: string) => GroupItem[] } }
const describedAs = (item: SearchItem) => (item.description?.en ?? item.description?.ar ?? "").replace(/\s+/g, " ").trim().slice(0, 160) || undefined;
const itemOf = (item: SearchItem): GroupItem => ({ id: item.id, label: label(item.title), en: item.title.en, ar: item.title.ar, ...(describedAs(item) ? { description: describedAs(item) } : {}) });

function planFor(target: LoadedTarget): Plan | null {
  if (target.kind === "gallery") return null;
  if (target.kind === "catalog") {
    const { menu } = target;
    if (!menu.items.length) return null;
    const titles = new Map(menu.items.map((item) => [item.id, label(item.title)]));
    const choices = new Map(menu.items.map((item) => [item.id, describedAs(item) ? `${label(item.title)}: ${describedAs(item)}`.slice(0, 120) : label(item.title)]));
    if (target.categoryId) return { subject: "menu item", things: menu.items.map(itemOf), titles, choices };
    const sections = menu.sections.filter((section) => itemsOfSection(menu, section.id).length > 0).slice(0, SECTIONS_PER_QUESTION);
    // A small catalog (or one section) is one tree; the section question only narrows a catalog that needs it.
    if (sections.length < 2 || menu.items.length <= MAX_OPTIONS) return { subject: "menu item", things: menu.items.map(itemOf), titles, choices };
    return { subject: "menu item", things: [], titles, choices, sections: { question: sectionQuestion(sections, "photo"), things: (id) => itemsOfSection(menu, id).map(itemOf) } };
  }
  if (!target.cards.length) return null;
  const things = target.cards.map((card): GroupItem => ({ id: card.id, en: card.title, label: card.description ? `${card.title}: ${card.description}` : card.title }));
  return { subject: target.kind === "services" ? "service" : "branch", things, titles: new Map(target.cards.map((card) => [card.id, card.title])) };
}

const galleryOf = (kind: PhotoKind): "food" | "place" | "other" => kind === "item" || kind === "drink" ? "food" : kind === "place" ? "place" : "other";
const decided = (answers: ClosedAnswer[], question: ClosedQuestion) => gate(question, answers.find((answer) => answer.questionId === question.id));

/** What the walk found as a claim on ids: every level decided: auto (its look-alikes ride along as the alternatives the owner can change to); the likeliest item at 0.5 or more but not decided: suggested; less: none (the candidates stay to tap). */
function claimOf(outcome: TreeOutcome, titles: ReadonlyMap<string, string>): Claim {
  const known = (ids: readonly string[]) => ids.filter((id) => titles.has(id));
  if (outcome.kind === "item") return titles.has(outcome.id) ? { match: "auto", itemId: outcome.id, candidates: [outcome.id, ...known(outcome.others)].slice(0, 3), confidence: outcome.confidence } : { match: "none", candidates: [], confidence: 0 };
  if (outcome.kind !== "suggest") return { match: "none", candidates: [], confidence: 0 };
  // an item its own level decided is suggested for it even when the levels above make it weaker (the batch may confirm it)
  const best = outcome.leaf && titles.has(outcome.leaf.id) ? outcome.leaf : outcome.best && outcome.best.confidence >= 0.5 && titles.has(outcome.best.id) ? outcome.best : null;
  const candidates = known([...(best ? [best.id] : []), ...outcome.ids]).filter((id, index, all) => all.indexOf(id) === index).slice(0, 3);
  return best ? { match: "suggested", itemId: best.id, candidates, confidence: best.confidence } : { match: "none", candidates, confidence: 0 };
}

const ELIMINATION_MAX = 4;
/** A photo still waiting for the batch's assignment: its claim, how the walk ended, and where it can be asked again. `asked`: the items of its elimination question (the second opinion's choices). */
type Pending = RoundEntry & { index: number; /** One-category uploads: the two looks' result (photo-flat.ts). */ flat?: FlatResult };

/** The elimination round: for each group that holds undecided photos, the items nobody has taken (`confident`: autos of this batch and items already holding a photo) are asked again alone.
 * One left: asked only when exactly one photo is undecided in the group (that item or "none of these"); 2 to 4 left: each undecided photo gets the leaf question over those. At most one call per photo.
 * Only a decided answer changes a claim, and only to `suggested` for that item (the second opinion confirms it); anything else leaves the photo as the walk found it. Returns how many calls were made and how many decided. */
async function eliminate(pending: Pending[], assigned: readonly Claim[], confident: ReadonlySet<string>, titles: ReadonlyMap<string, string>, subject: string, classify: (image: OnboardingImage, question: ClosedQuestion) => Promise<ClosedAnswer[] | null>): Promise<{ asked: number; decided: number }> {
  const groups = new Map<string, { group: Extract<PhotoNode, { kind: "group" }>; entries: Pending[] }>();
  pending.forEach((entry, position) => {
    if (entry.outcome.kind !== "suggest" || !entry.outcome.group || assigned[position]!.match === "auto") return;
    // A photo whose likeliest item already has a photo is most likely that item's extra photo, not another item: it is not forced onto the items that are left.
    const likeliest = entry.outcome.best?.id ?? entry.outcome.contenders[0];
    if (likeliest && confident.has(likeliest)) return;
    const key = `${entry.treeKey}|${entry.outcome.group.id}`;
    groups.set(key, { group: entry.outcome.group, entries: [...(groups.get(key)?.entries ?? []), entry] });
  });
  const stats = { asked: 0, decided: 0 };
  await Promise.all([...groups.values()].flatMap(({ group, entries }) => {
    const left = leaves(group).filter((id) => titles.has(id) && !confident.has(id));
    if (!left.length || left.length > ELIMINATION_MAX || (left.length === 1 && entries.length !== 1)) return [];
    const question = eliminationQuestion(group, left, subject);
    return entries.map(async (entry) => {
      stats.asked++;
      const answer = (await classify(entry.image, question))?.find((candidate) => candidate.questionId === question.id);
      const verdict = gate(question, answer);
      const picked = verdict.decided && left.find((id) => verdict.optionId === `item:${id}` && entry.outcome.kind === "suggest" && entry.outcome.contenders.includes(id));
      if (!picked) return;
      stats.decided++;
      entry.asked = [picked, ...left.filter((id) => id !== picked)];
      entry.claim = { match: "suggested", itemId: picked, candidates: entry.asked.slice(0, 3), confidence: Math.max(0, ...(answer?.ranked ?? []).filter((ranked) => ranked.optionId === verdict.optionId).map((ranked) => ranked.confidence)) };
    });
  }));
  return stats;
}

/** GLM must be at least this sure of the item d1 picked for the second opinion to make the photo `auto`. */
const SECOND_MIN_CONFIDENCE = 0.9;
/** When d1 decided the item at its own level (`leaf`: the siblings' question passed the 0.9 / 0.3 gate) and only a level above was unsure, two models agree on one item:
 *  GLM's agreement at this or more is enough (eval59 run 3: GLM named the right item 18 times of 21 but under 0.9 for most, so 14 of 44 exact photos were placed). */
const SECOND_MIN_LEAF = 0.8;
/** An elimination answer (d1 made to choose among the items nobody took, where live it picked a look-alike of an item missing from the menu at 0.95) needs GLM to be surer still. */
const SECOND_MIN_ELIMINATED = 0.95;
/** d1's item, its look-alikes and the runner-up group's items (Latte beside Flat White and Cappuccino). */
const SECOND_MAX_OPTIONS = 5;
/** What the second opinion did in one batch: photos asked, GLM picking d1's item (confident), and everything else (another item, none, unsure, no answer). */
export interface SecondOpinionStats { asked: number; agreed: number; disagreed: number }

/** The second opinion: each photo that is still only `suggested` (not an extra photo of a taken item) is put to GLM as the same closed choice d1 answered; `auto` only when GLM picks d1's item with confidence.
 * The photos of one item are asked one after the other (strongest first) and the asking stops at the first that agrees, so an item takes at most one `auto` and the rest are extra photos. */
async function secondOpinion(pending: Pending[], confident: ReadonlySet<string>, titles: ReadonlyMap<string, string>, choices: ReadonlyMap<string, string>, choose: ((image: OnboardingImage, options: Array<{ id: string; label: string }>) => Promise<{ id: string | null; confidence: number } | null>) | undefined): Promise<SecondOpinionStats> {
  const stats: SecondOpinionStats = { asked: 0, agreed: 0, disagreed: 0 };
  const byItem = new Map<string, Pending[]>();
  for (const entry of pending) {
    // d1's pick: its decided last level, the suggested item, or the look-alike pick. A walk that ended under a suggestion (0.3 to 0.5) is no longer asked: held-out HO_0028,
    // a plain croissant d1 leaned 0.45 against 0.36 to Croissant Roll Plain, was placed there when GLM said so at 0.9. An item that already holds a photo is that photo's extra, never asked.
    const leaf = entry.outcome.kind === "suggest" ? entry.outcome.leaf : undefined;
    const best = entry.asked ? entry.claim.itemId : entry.keyPick ?? leaf?.id ?? (entry.claim.match === "suggested" ? entry.claim.itemId : narrowedPick(entry));
    if (!choose || !best || !titles.has(best) || confident.has(best)) continue;
    byItem.set(best, [...(byItem.get(best) ?? []), entry]);
  }
  await Promise.all([...byItem.entries()].map(async ([itemId, entries]) => {
    const strength = (entry: Pending) => entry.keyPick === itemId ? Math.max(0.5, entry.outcome.kind === "suggest" && entry.outcome.leaf?.id === itemId ? entry.outcome.leaf.confidence : 0)
      : entry.outcome.kind === "suggest" && entry.outcome.leaf?.id === itemId ? entry.outcome.leaf.confidence
      : entry.claim.match === "none" && entry.outcome.kind === "suggest" ? entry.outcome.best?.confidence ?? 0 : entry.claim.confidence;
    for (const entry of entries.sort((a, b) => strength(b) - strength(a) || a.index - b.index)) {
      const outcome = entry.outcome.kind === "suggest" ? entry.outcome : undefined;
      const ids = [...new Set([itemId, ...(entry.narrowed ?? []), ...(entry.asked ?? []), ...entry.claim.candidates, ...(outcome?.rivals ?? []), ...(outcome?.ids ?? [])])].filter((id) => titles.has(id)).slice(0, SECOND_MAX_OPTIONS);
      stats.asked++;
      const answer = await Promise.resolve().then(() => choose!(entry.image, ids.map((id) => ({ id, label: choices.get(id) ?? titles.get(id)! })))).catch(() => null);
      const weak = entry.claim.match === "none" && narrowedPick(entry) === itemId;
      const bar = entry.asked ? SECOND_MIN_ELIMINATED : entry.keyPick === itemId || outcome?.leaf?.id === itemId ? SECOND_MIN_LEAF : weak ? SECOND_MIN_NARROWED : SECOND_MIN_CONFIDENCE;
      if (answer?.id === itemId && answer.confidence >= bar) { stats.agreed++; entry.claim = { match: "auto", itemId, candidates: [itemId, ...ids.filter((id) => id !== itemId)].slice(0, 3), confidence: strength(entry) }; return; }
      stats.disagreed++;
    }
  }));
  return stats;
}

export type PhotoModels = { decision: DecisionModel; vision?: Pick<VisionTextModel, "groupMenuItems" | "describePhoto" | "choosePhotoItem" | "sameDish" | "writeLookalikeKeys"> | undefined; /** Keeps the model's grouping of a section beyond one isolate. */ groupStore?: GroupStore | undefined;
  /** The look-alike questions (photo-keys.ts). Off: live on eval59 (2265c57) they placed no more photos, cost about 20% more and made 4 wrong suggestions; kept for measuring only. */ lookalikes?: boolean };

export async function matchProductPhotos(models: PhotoModels, input: { images: readonly OnboardingImage[]; target: PhotoTarget; loaded: LoadedTarget }): Promise<PhotoMatchResult> {
  const photos: PhotoResult[] = [];
  let modelDown = false;
  const plan = planFor(input.loaded);
  // A photo uploaded into one menu category: the two looks over that category's items, names only (photo-flat.ts); other targets keep the walk.
  const flavoured = flavoursOf(input.loaded.kind === "catalog" ? input.loaded.menu.items : []);
  const flat = plan && input.loaded.kind === "catalog" && input.loaded.categoryId ? { items: plan.things.map((thing) => ({ id: thing.id, label: thing.label })), category: input.loaded.sectionTitle ?? "menu", expected: new Set(input.target.kind === "catalog" ? input.target.itemIds ?? [] : []) } : null;
  // The tree is built once per section (and cached by its items), before the first photo that needs it.
  const trees = new Map<string, ReturnType<typeof groupSection>>();
  // each tree's items, and its look-alike sets asked for only when a photo needs them
  const thingsOf = new Map<string, GroupItem[]>();
  const keySets = new Map<string, Promise<LookalikeSet[]>>();
  const setsOf = (treeKey: string) => { if (!keySets.has(treeKey)) keySets.set(treeKey, sectionKeys(thingsOf.get(treeKey) ?? [], models.vision, models.groupStore).catch(() => [])); return keySets.get(treeKey)!; };
  const treeOf = (key: string, things: GroupItem[]) => { if (!trees.has(key)) { trees.set(key, groupSection(things, models.vision, models.groupStore)); thingsOf.set(key, things); } return trees.get(key)!; };
  const root = plan && !plan.sections && !flat ? await treeOf("all", plan.things) : null;
  const rootTree = root?.tree ?? null;
  // Matched photos wait for the batch's assignment (one photo per item) before they are final.
  const pending: Pending[] = [];
  const one = async (image: OnboardingImage, index: number): Promise<void> => {
    const flatQuestions = flat ? lookOne(flat.items, flat.category, image.id, flavoured, flat.expected) : [];
    const rootQuestion = flatQuestions[0] ?? plan?.sections?.question ?? (plan && rootTree ? levelQuestion(rootTree, plan.subject) : null);
    const questions = [imageGuardQuestion, imageKindQuestion, imageQualityQuestion, ...(flat ? flatQuestions : rootQuestion ? [rootQuestion] : [])];
    const finish = (status: PhotoStatus, rest: Partial<PhotoResult> = {}) => { photos[index] = { imageId: image.id, status, match: "none", candidates: [], ...rest }; };
    const send = (more: ClosedQuestion[], purpose = "photo.walk") => models.decision.classify({ image: { bytes: image.bytes, mimeType: image.mimeType }, questions: more, purpose });
    let answers: ClosedAnswer[];
    try { answers = await send(questions, "photo.guard"); } catch (error) {
      if (error instanceof ImageTooLargeError) { finish("too_large"); return; }
      // One photo's failure is that photo's `unsure` (the owner app sends it again alone); it never fails the batch.
      if (!(error instanceof ModelUnavailableError)) console.error(JSON.stringify({ code: "photo_match_failed", reason: error instanceof Error ? error.name : "unknown" }));
      modelDown = true; finish("unsure"); return;
    }
    // Refused only when a bad guard option passed the gate. An unsure guard is still used (section 0.3, as for brand inputs): a plain food photo holds no
    // text, so live d1 answers "unclear" 0.4 to 0.7 on most of them, and the owner's own photo only ever gets a closed choice the owner confirms.
    const guard = guardVerdict(imageGuardQuestion, answers.find((answer) => answer.questionId === imageGuardQuestion.id), "clean");
    if (guard.verdict === "refused") { finish("refused"); return; }
    const kind = decided(answers, imageKindQuestion);
    if (!kind.decided) { finish("unsure"); return; }
    const shows = kind.optionId as PhotoKind;
    const quality = decided(answers, imageQualityQuestion);
    if (quality.decided && quality.optionId !== "clear") { finish("not_clear", { kind: shows }); return; }
    if (input.loaded.kind === "gallery") { finish("ok", { kind: shows, gallery: galleryOf(shows) }); return; }
    // A menu page or a logo is never an item's, a service's or a branch's photo; the owner app can offer it elsewhere.
    if (!plan || !rootQuestion || shows === "menu_page" || shows === "logo" || (input.loaded.kind === "catalog" && shows !== "item" && shows !== "drink")) { finish("ok", { kind: shows }); return; }
    try {
      // A call that finds the model down is that photo's `unsure` match: it stays unmatched and the batch goes on.
      const down = () => { modelDown = true; return null; };
      const photoAsk = async (more: ClosedQuestion[]) => { try { return await send(more); } catch (error) { if (error instanceof ModelUnavailableError) return down(); throw error; } };
      // The description is the vision model's, read once per photo; its failure only means no fallback (never the decision model being down).
      const describe = models.vision?.describePhoto;
      let described: Promise<string | null> | undefined;
      const ask = { photo: photoAsk,
        ...(describe ? { description: () => described ??= describe.call(models.vision, { bytes: image.bytes, mimeType: image.mimeType }, { batch: false }).catch(() => null) } : {}),
        text: async (text: string, more: ClosedQuestion[]) => { try { return await models.decision.classify({ text, questions: more, purpose: "photo.walk" }); } catch (error) { if (error instanceof ModelUnavailableError) return null; throw error; } } };
      if (flat) {
        const found = await finishFlat(flat.items, flat.category, image.id, flatQuestions, answers, photoAsk, flat.expected);
        finish("ok", { kind: shows });
        const outcome: TreeOutcome = found.match === "auto" && found.itemId ? { kind: "item", id: found.itemId, confidence: found.confidence, others: found.candidates.slice(1) } : { kind: "suggest", ids: found.candidates, contenders: [] };
        pending.push({ index, claim: { match: found.match, itemId: found.itemId, candidates: found.candidates, confidence: found.confidence }, outcome, treeKey: "flat", image, drink: shows === "drink", flat: found });
        return;
      }
      let tree = rootTree, treeKey = "all", question = rootQuestion, answer = answers.find((entry) => entry.questionId === rootQuestion.id);
      if (plan.sections) {
        const section = gate(rootQuestion, answer);
        const sectionId = section.decided && section.optionId !== SECTION_NONE && section.optionId !== SECTION_UNCLEAR ? section.optionId.slice(sectionOptionId("").length) : null;
        const things = sectionId ? plan.sections.things(sectionId) : [];
        if (!things.length) { finish("ok", { kind: shows }); return; }
        const grouped = await treeOf(`section:${sectionId}`, things);
        tree = grouped.tree; treeKey = `section:${sectionId}`;
        question = levelQuestion(tree, plan.subject);
        const second = await photoAsk([question]);
        if (!second) { finish("ok", { kind: shows }); return; }
        answer = second.find((entry) => entry.questionId === question.id);
      }
      const outcome = await resolveTree(tree!, question, answer, ask, plan.subject);
      const claim = claimOf(outcome, plan.titles);
      finish("ok", { kind: shows });
      pending.push({ index, claim, outcome, treeKey, image, drink: shows === "drink" });
    } catch (error) {
      console.error(JSON.stringify({ code: "photo_match_failed", reason: error instanceof Error ? error.name : "unknown" }));
      finish("unsure");
    }
  };
  // A few photos at a time (the order of the results is the order sent).
  let nextIndex = 0;
  const queue = input.images.slice(0, PHOTOS_PER_BATCH);
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => { while (nextIndex < queue.length) { const index = nextIndex++; await one(queue[index]!, index); } }));
  pending.sort((a, b) => a.index - b.index);
  // Elimination round, then one main photo per item: the stronger match wins; a photo decided for an item that already holds one is its more photo (catalog items only) or a suggestion.
  const earlier = input.loaded.kind === "catalog" ? input.loaded.earlier ?? [] : [];
  const taken = new Set([...[...(input.loaded.kind === "catalog" ? input.loaded.notes ?? [] : [])].flatMap(([id, note]) => note.taken ? [id] : []), ...earlier]);
  const titles = plan?.titles ?? new Map<string, string>();
  let assigned = assignBatch(pending.map((entry) => entry.claim), taken, input.loaded.kind === "catalog");
  if (plan && pending.length && !flat) {
    const confident = new Set([...taken, ...assigned.flatMap((claim) => claim.match === "auto" && claim.itemId ? [claim.itemId] : [])]);
    const classify = async (image: OnboardingImage, question: ClosedQuestion) => models.decision.classify({ image: { bytes: image.bytes, mimeType: image.mimeType }, questions: [question], purpose: "photo.elimination" }).catch(() => null);
    const stats = await eliminate(pending, assigned, confident, titles, plan.subject, classify);
    if (stats.decided) assigned = assignBatch(pending.map((entry) => entry.claim), taken, input.loaded.kind === "catalog");
    const keyAsk = async (image: OnboardingImage, questions: ClosedQuestion[]) => models.decision.classify({ image: { bytes: image.bytes, mimeType: image.mimeType }, questions, purpose: "photo.keys" }).catch(() => null);
    const keys = models.lookalikes ? await lookalikeRound(pending, assigned, setsOf, keyAsk, CONCURRENCY) : { picked: 0 };
    if (keys.picked) assigned = assignBatch(pending.map((entry) => entry.claim), taken, input.loaded.kind === "catalog");
    const choose = models.vision?.choosePhotoItem && ((image: OnboardingImage, options: Array<{ id: string; label: string }>) => models.vision!.choosePhotoItem!({ bytes: image.bytes, mimeType: image.mimeType }, options, { batch: false }));
    const second = await secondOpinion(pending, new Set([...taken, ...assigned.flatMap((claim) => claim.match === "auto" && claim.itemId ? [claim.itemId] : [])]), titles, plan.choices ?? titles, choose);
    if (second.agreed) assigned = assignBatch(pending.map((entry) => entry.claim), taken, input.loaded.kind === "catalog");
  }
  // The more-photo check: a decided photo kept as an item's more photo is checked against the item's own photo of this batch by the vision model; only a sure "same" keeps it
  const same = models.vision?.sameDish && ((first: OnboardingImage, second: OnboardingImage) => models.vision!.sameDish!({ bytes: first.bytes, mimeType: first.mimeType }, { bytes: second.bytes, mimeType: second.mimeType }, { batch: false }));
  // a one-category photo that passed the two looks' gate is as sure for a second photo of an item as for the first (owner decision 2026-12-21): no same-dish check
  if (!flat) assigned = await checkMorePhotos(pending, assigned, same, new Set(earlier));
  // An item that comes in flavours or colours (a merged family): d1 names the flavour of each automatic photo, and only a decided one tags the photo to it.
  const chosen = flat ? new Map(pending.flatMap((entry, position) => { const id = assigned[position]!.match === "auto" ? assigned[position]!.itemId : undefined; const sure = id ? entry.flat?.flavours.get(id)?.decided : undefined; return sure !== undefined ? [[position, sure] as const] : []; }))
    : flavoured.size ? await flavourRound(assigned, pending.map((entry) => entry.image), flavoured, (image, question) => models.decision.classify({ image, questions: [question], purpose: "photo.flavour" })) : new Map<number, number>();
  pending.forEach((entry, position) => {
    const final = assigned[position]!;
    photos[entry.index] = { ...photos[entry.index]!, match: final.match, ...(final.itemId ? { itemId: final.itemId } : {}), ...(final.reason ? { reason: final.reason } : {}), ...(final.confirm ? { confirm: true as const } : {}), ...(chosen.has(position) ? { choice: chosen.get(position)! } : {}),
      ...(final.itemId && entry.flat?.flavours.get(final.itemId)?.likeliest !== undefined ? { flavourGuess: entry.flat.flavours.get(final.itemId)!.likeliest! } : {}),
      ...(final.match !== "auto" && entry.outcome.kind === "suggest" && entry.outcome.group ? { group: entry.outcome.group.short } : {}),
      candidates: final.candidates.filter((id) => id !== final.itemId || final.match !== "auto").flatMap((id) => titles.has(id) ? [{ id, title: titles.get(id)! }] : []) };
  });
  return { target: input.target, photos, reviewed: !modelDown };
}

// Owns turning a finished request into a change: what still has to be asked, which class it is (instant, confirm,
// preview), the confirmation wording, and running it through the owner app's domain functions after the same
// permission and plan checks. Excludes understanding the message (commands.ts) and publishing (publisher.ts).
import { getCatalog, type CatalogProduct } from "../domain/catalog";
import { addCatalogItem, editCatalogItem, type CatalogItemChange } from "../domain/catalog-item-edit";
import { setProductSoldOut } from "../domain/catalog-sold-out";
import { getBusinessEntitlements } from "../domain/entitlements";
import { DomainError } from "../domain/errors";
import type { TelegramButton } from "./telegram-api";
import { ask, cleared, reply, type ActionContext } from "./chat";
import { advanceAnnouncement } from "./announcement";
import { advanceHours } from "./hours";
import { botMay, type BotPerson } from "./links";
import { advanceLoyalty } from "./loyalty";
import { advanceNotices } from "./notice-settings";
import { advanceEndOffer } from "./offer-end";
import { notForNow } from "./offer-guard";
import { appLine, offerGuardText } from "./offer-guard-texts";
import { readBuyGet } from "./offer-read";
import { advanceNewOffer } from "./offers";
import type { PublishOutcome } from "./publisher";
import { PUBLISH_NOW, RETRY_PUBLISH, hasOtherUnpublishedEdits, markBotRevision } from "./publish-queue";
import type { RequestDraft, SessionState } from "./session";
import { optionPriceTargets } from "./questions";
import { specialText } from "./special-menu-texts";
import { botText } from "./texts";
import { answerWithoutModel, offerReports } from "./report-replies";

export function money(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return "-";
  const pounds = minor / 100;
  return `${Number.isInteger(pounds) ? pounds : pounds.toFixed(2)} جنيه`;
}

export function itemName(product: Pick<CatalogProduct, "title">): string {
  return product.title.ar || product.title.en || Object.values(product.title)[0] || "";
}

/** Moves a request one step: asks for what is missing, asks to confirm, or runs it. Returns the next session state. */
export async function advance(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const draft = state.draft;
  if (!draft) return state;
  const done = cleared(state);
  if (draft.intent === "help") { await reply(ctx, botText.help); return done; }
  if (draft.intent === "new_offer") return advanceNewOffer(ctx, state);
  if (draft.intent === "end_offer") return advanceEndOffer(ctx, state);
  if (draft.intent === "loyalty") return advanceLoyalty(ctx, state);
  // commands.ts starts one from its words; only a voice note comes here
  if (draft.intent === "special_menu") { await reply(ctx, specialText.typeIt); return done; }
  if (draft.intent === "hours" || draft.intent === "closed_today") return advanceHours(ctx, state);
  if (draft.intent === "announcement") return advanceAnnouncement(ctx, state);
  if (draft.intent === "bot_messages") return advanceNotices(ctx, state);
  // Numbers asked by the intent button or a voice note: a wish for a new offer is answered with suggestions, else the report buttons.
  if (draft.intent === "analytics") return await answerWithoutModel(ctx, done, draft.text ?? "") ?? (await offerReports(ctx), done);
  if (draft.intent === "unclear" || draft.intent === "multiple") { await reply(ctx, botText.notUnderstood); return done; }

  const entitlements = await getBusinessEntitlements(ctx.db, ctx.person.businessId);
  if (!entitlements.catalog) { await reply(ctx, botText.catalogNotInPlan); return done; }
  const catalog = await getCatalog(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId });
  if (!catalog) { await reply(ctx, botText.failed); return done; }
  const dirty = await hasOtherUnpublishedEdits({ DB: ctx.db }, ctx.person.pageId, catalog);

  if (draft.intent === "new_item") return advanceNewItem(ctx, state, draft, dirty, done);

  const product = catalog.products.find((candidate) => candidate.id === draft.itemId);
  if (!product) {
    await reply(ctx, botText.typeItemName);
    return { ...state, awaiting: "item_name", nonce: undefined, choices: undefined };
  }
  const name = itemName(product);
  if (draft.intent === "sold_out" || draft.intent === "back") return runSoldOut(ctx, done, product, draft.intent === "sold_out");

  if (draft.intent === "hide_item") {
    if (dirty && draft.publishAll === undefined) {
      return { ...(await ask(ctx, state, `${botText.otherEdits}\nهخفي ${name}.`, [
        { label: botText.buttons.publishAll, value: "publish_all" }, { label: botText.buttons.draftOnly, value: "draft_only" }, { label: botText.buttons.no, value: "no" }])), awaiting: "choice" };
    }
    return runEdit(ctx, done, product, [{ field: "visible", visible: false }], `خفيت ${name} من المنيو`, draft.publishAll !== false, "instant");
  }

  // "buy and get" beside a price: an offer of the app, or two requests
  const gift = draft.text ? readBuyGet(draft.text) : null;
  if (gift) { await reply(ctx, gift.kind === "app" ? appLine(gift) : botText.sendOneByOne); return done; }
  // price: it changes at once and for everyone, so one said for a time or for some orders is not made
  if (draft.text && notForNow(draft.text, product, ctx.now.toISOString().slice(0, 10))) { await reply(ctx, offerGuardText.priceNow); return done; }
  const target = draft.target ?? "whole";
  if (draft.priceMinor === undefined) {
    await reply(ctx, botText.typePrice);
    return { ...state, awaiting: "price_number", nonce: undefined, choices: undefined };
  }
  const option = target === "whole" ? null : optionPriceTargets(product).find((candidate) => candidate.id === target) ?? null;
  const oldPrice = option ? (product.priceMinor ?? 0) + optionDelta(product, option.groupIndex, option.valueIndex) : product.priceMinor;
  const label = option ? `${name} (${option.label})` : name;
  const change: CatalogItemChange = option
    ? { field: "option_price", groupIndex: option.groupIndex, valueIndex: option.valueIndex, priceMinor: draft.priceMinor }
    : { field: "price", priceMinor: draft.priceMinor };
  if (state.awaiting !== "confirm") {
    const big = oldPrice !== null && oldPrice > 0 && Math.abs(draft.priceMinor - oldPrice) / oldPrice > 0.5;
    const text = `${big ? "التغيير كبير: " : ""}${label} من ${money(oldPrice)} لـ ${money(draft.priceMinor)}${big ? "، متأكد؟" : "؟"}${dirty ? `\n${botText.otherEdits}` : ""}`;
    const choices = dirty
      ? [{ label: botText.buttons.publishAll, value: "publish_all" }, { label: botText.buttons.draftOnly, value: "draft_only" }, { label: botText.buttons.no, value: "no" }]
      : [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }];
    return { ...(await ask(ctx, state, text, choices)), awaiting: "confirm" };
  }
  return runEdit(ctx, done, product, [change], `${label} بقى ${money(draft.priceMinor)}`, draft.publishAll !== false, "batched");
}

function optionDelta(product: CatalogProduct, groupIndex: number, valueIndex: number): number {
  const group = product.options[groupIndex] as { values?: unknown[] } | undefined;
  const value = group?.values?.[valueIndex];
  const delta = value && typeof value === "object" ? (value as { priceMinorDelta?: unknown }).priceMinorDelta : undefined;
  return typeof delta === "number" ? delta : 0;
}

async function advanceNewItem(ctx: ActionContext, state: SessionState, draft: RequestDraft, dirty: boolean, done: SessionState): Promise<SessionState> {
  const item = draft.newItem ?? {};
  const page = await ctx.db.prepare("SELECT language FROM business_pages WHERE id=? AND business_id=?").bind(ctx.person.pageId, ctx.person.businessId)
    .first<{ language: "en" | "ar" }>();
  const pageLanguage = page?.language === "en" ? "en" : "ar";
  if (!item.nameAr && !item.nameEn) {
    await reply(ctx, botText.typeNewItemName);
    return { ...state, awaiting: "new_item_name", nonce: undefined, choices: undefined };
  }
  if (!(pageLanguage === "ar" ? item.nameAr : item.nameEn)) {
    await reply(ctx, botText.typeNameIn(pageLanguage));
    return { ...state, awaiting: "new_item_name", nonce: undefined, choices: undefined };
  }
  if (item.priceMinor === undefined) {
    await reply(ctx, botText.typeNewItemPrice);
    return { ...state, awaiting: "price_number", nonce: undefined, choices: undefined };
  }
  const label = [item.nameAr, item.nameEn].filter(Boolean).join(" / ");
  if (state.awaiting !== "confirm") {
    const text = `صنف جديد: ${label}، بسعر ${money(item.priceMinor)}. هيتضاف في آخر المنيو، والصورة تقدر تضيفها من التطبيق.${dirty ? `\n${botText.otherEdits}` : ""}`;
    const choices = dirty
      ? [{ label: botText.buttons.publishAll, value: "publish_all" }, { label: botText.buttons.draftOnly, value: "draft_only" }, { label: botText.buttons.no, value: "no" }]
      : [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }];
    return { ...(await ask(ctx, state, text, choices)), awaiting: "confirm" };
  }
  if (!await botMay(ctx.db, ctx.person, "catalog:products_edit")) { await reply(ctx, botText.notAllowed); return done; }
  let auditId: string;
  let revision: number;
  try {
    ({ auditId, catalog: { revision } } = await addCatalogItem(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId,
      item: { title: { ...(item.nameAr ? { ar: item.nameAr } : {}), ...(item.nameEn ? { en: item.nameEn } : {}) }, priceMinor: item.priceMinor },
      actorId: ctx.person.actor.identityId, source: "bot", now: ctx.now }));
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    await reply(ctx, botText.failed);
    return done;
  }
  await finishWithPublish(ctx, `ضفت ${label}`, draft.publishAll !== false, "batched", auditId, revision);
  return done;
}

async function runSoldOut(ctx: ActionContext, done: SessionState, product: CatalogProduct, soldOut: boolean): Promise<SessionState> {
  if (!await botMay(ctx.db, ctx.person, "catalog:products_edit") || !await botMay(ctx.db, ctx.person, "page:publish")) {
    await reply(ctx, botText.notAllowed);
    return done;
  }
  await setProductSoldOut(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId, productId: product.id, soldOut, now: ctx.now });
  const auditId = crypto.randomUUID();
  await ctx.db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,'catalog.product.sold_out',?,'catalog_product',?,'succeeded',?,?)`)
    .bind(auditId, ctx.person.actor.identityId, ctx.person.businessId, product.id, JSON.stringify({ source: "bot", soldOut }), ctx.now.toISOString()).run();
  const outcome = await ctx.publisher.republishLive(ctx.person);
  const base = soldOut ? `تمام، ${itemName(product)} خلصان النهارده، وهيرجع لوحده الساعة 4 الفجر.` : `تمام، ${itemName(product)} رجع.`;
  await ctx.telegram.sendMessage(ctx.person.chatId, outcome.status === "failed" ? `${base} ${botText.savedNotLive}` : base,
    [[{ text: botText.buttons.undo, callbackData: `u:${auditId}` }]]);
  return done;
}

async function runEdit(ctx: ActionContext, done: SessionState, product: CatalogProduct, changes: CatalogItemChange[], doneText: string,
  publish: boolean, urgency: "instant" | "batched"): Promise<SessionState> {
  if (!await botMay(ctx.db, ctx.person, "catalog:products_edit")) { await reply(ctx, botText.notAllowed); return done; }
  let auditId: string;
  let revision: number;
  try {
    ({ auditId, catalog: { revision } } = await editCatalogItem(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId, productId: product.id, changes,
      actorId: ctx.person.actor.identityId, source: "bot", now: ctx.now }));
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    await reply(ctx, error.code === "option_price_below_item_price" ? "سعر الحجم ده مينفعش يبقى أقل من سعر الصنف نفسه." : botText.failed);
    return done;
  }
  await finishWithPublish(ctx, doneText, publish, urgency, auditId, revision);
  return done;
}

/** The change's result line, with Undo (30 minutes) and, while it waits in a batch, "publish now". */
export async function finishWithPublish(ctx: ActionContext, doneText: string, publish: boolean, urgency: "instant" | "batched", auditId?: string, revision?: number): Promise<void> {
  const undo: TelegramButton[] = auditId ? [{ text: botText.buttons.undo, callbackData: `u:${auditId}` }] : [];
  const send = (text: string, extra: TelegramButton[] = []) => ctx.telegram.sendMessage(ctx.person.chatId, text, [...extra, ...undo].length ? [[...extra, ...undo]] : undefined);
  if (!publish) { await send(`${doneText}. اتحفظ في المسودة، وتقدر تنشره من التطبيق.`); return; }
  if (!await botMay(ctx.db, ctx.person, "page:publish")) { await send(`${doneText}. اتحفظ، بس النشر محتاج صلاحية من صاحب الكافيه.`); return; }
  if (revision !== undefined) await markBotRevision({ DB: ctx.db }, { businessId: ctx.person.businessId, pageId: ctx.person.pageId, actorId: ctx.person.actor.identityId, revision, now: ctx.now });
  const outcome: PublishOutcome = await ctx.publisher.publishCatalog(ctx.person, urgency);
  if (outcome.status === "published") await send(`${doneText}، واتنشر.`);
  else if (outcome.status === "scheduled") {
    const minutes = Math.max(1, Math.round((Date.parse(outcome.atUtc) - ctx.now.getTime()) / 60_000));
    const when = minutes === 1 ? "دقيقة" : minutes === 2 ? "دقيقتين" : `${minutes} دقيقة`;
    await send(`${doneText}. هنشره بعد ${when}، لو عندك تعديل تاني ابعته.`, [{ text: botText.buttons.publishNow, callbackData: PUBLISH_NOW }]);
  }
  else if (outcome.status === "unchanged") await send(`${doneText}.`);
  else await send(`${doneText}، بس النشر وقع. التعديل محفوظ.`, [{ text: botText.buttons.retry, callbackData: RETRY_PUBLISH }]);
}

/** The "publish now" and "try again" buttons. */
export async function publishNowFor(ctx: ActionContext, publishNow: (person: BotPerson) => Promise<PublishOutcome>): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, "page:publish")) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.notAllowed); return; }
  const outcome = await publishNow(ctx.person);
  await ctx.telegram.sendMessage(ctx.person.chatId, outcome.status === "published" ? botText.publishedNow : outcome.status === "unchanged" ? botText.nothingToPublish : botText.failed,
    outcome.status === "failed" ? [[{ text: botText.buttons.retry, callbackData: RETRY_PUBLISH }]] : undefined);
}

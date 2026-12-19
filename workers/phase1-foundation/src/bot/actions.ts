// Owns turning a finished request into a change: what still has to be asked, which class it is (instant, confirm,
// preview), the confirmation wording, and running it through the owner app's domain functions after the same
// permission and plan checks. Excludes understanding the message (commands.ts) and publishing (publisher.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { getCatalog, type CatalogProduct } from "../domain/catalog";
import { addCatalogItem, editCatalogItem, type CatalogItemChange } from "../domain/catalog-item-edit";
import { setProductSoldOut } from "../domain/catalog-sold-out";
import { getBusinessEntitlements } from "../domain/entitlements";
import { DomainError } from "../domain/errors";
import type { TelegramButton, TelegramClient } from "./telegram-api";
import { botMay, type BotPerson } from "./links";
import type { Publisher, PublishOutcome } from "./publisher";
import { newNonce, type RequestDraft, type SessionState } from "./session";
import { optionPriceTargets } from "./questions";
import { botText } from "./texts";

export interface ActionContext {
  db: D1Database;
  telegram: TelegramClient;
  publisher: Publisher;
  person: BotPerson;
  now: Date;
}

const NOT_IN_BOT_YET = new Set(["new_offer", "end_offer", "hours", "closed_today", "announcement", "loyalty", "analytics"]);

export function money(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return "-";
  const pounds = minor / 100;
  return `${Number.isInteger(pounds) ? pounds : pounds.toFixed(2)} جنيه`;
}

export function itemName(product: Pick<CatalogProduct, "title">): string {
  return product.title.ar || product.title.en || Object.values(product.title)[0] || "";
}

/** Shows buttons tied to a fresh nonce; each button's meaning is kept by index in the session. */
export async function ask(ctx: ActionContext, state: SessionState, text: string, choices: Array<{ label: string; value: string }>, perRow = 2): Promise<SessionState> {
  const nonce = newNonce();
  const buttons: TelegramButton[][] = [];
  choices.forEach((choice, index) => {
    if (index % perRow === 0) buttons.push([]);
    buttons.at(-1)!.push({ text: choice.label, callbackData: `p:${nonce}:${index}` });
  });
  await ctx.telegram.sendMessage(ctx.person.chatId, text, buttons);
  return { ...state, nonce, choices: choices.map((choice) => choice.value) };
}

async function reply(ctx: ActionContext, text: string): Promise<void> {
  await ctx.telegram.sendMessage(ctx.person.chatId, text);
}

/** Moves a request one step: asks for what is missing, asks to confirm, or runs it. Returns the next session state. */
export async function advance(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const draft = state.draft;
  if (!draft) return state;
  const done: SessionState = { ...state, draft: undefined, awaiting: undefined, nonce: undefined, choices: undefined };
  if (draft.intent === "help") { await reply(ctx, botText.help); return done; }
  if (draft.intent === "undo") { await reply(ctx, botText.undoSoon); return done; }
  if (NOT_IN_BOT_YET.has(draft.intent)) { await reply(ctx, botText.notInBotYet); return done; }
  if (draft.intent === "unclear" || draft.intent === "multiple") { await reply(ctx, botText.notUnderstood); return done; }

  const entitlements = await getBusinessEntitlements(ctx.db, ctx.person.businessId);
  if (!entitlements.catalog) { await reply(ctx, botText.catalogNotInPlan); return done; }
  const catalog = await getCatalog(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId });
  if (!catalog) { await reply(ctx, botText.failed); return done; }
  const dirty = catalog.revision !== catalog.publishedRevision;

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

  // price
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
  try {
    await addCatalogItem(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId,
      item: { title: { ...(item.nameAr ? { ar: item.nameAr } : {}), ...(item.nameEn ? { en: item.nameEn } : {}) }, priceMinor: item.priceMinor },
      actorId: ctx.person.actor.identityId, source: "bot", now: ctx.now });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    await reply(ctx, botText.failed);
    return done;
  }
  await finishWithPublish(ctx, `ضفت ${label}`, draft.publishAll !== false, "batched");
  return done;
}

async function runSoldOut(ctx: ActionContext, done: SessionState, product: CatalogProduct, soldOut: boolean): Promise<SessionState> {
  if (!await botMay(ctx.db, ctx.person, "catalog:products_edit") || !await botMay(ctx.db, ctx.person, "page:publish")) {
    await reply(ctx, botText.notAllowed);
    return done;
  }
  await setProductSoldOut(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId, productId: product.id, soldOut, now: ctx.now });
  const outcome = await ctx.publisher.republishLive(ctx.person);
  const base = soldOut ? `تمام، ${itemName(product)} خلصان النهارده، وهيرجع لوحده الساعة 4 الفجر.` : `تمام، ${itemName(product)} رجع.`;
  await reply(ctx, outcome.status === "failed" ? `${base} بس الصفحة متحدّثتش، هتتحدّث مع أول نشر.` : base);
  return done;
}

async function runEdit(ctx: ActionContext, done: SessionState, product: CatalogProduct, changes: CatalogItemChange[], doneText: string,
  publish: boolean, urgency: "instant" | "batched"): Promise<SessionState> {
  if (!await botMay(ctx.db, ctx.person, "catalog:products_edit")) { await reply(ctx, botText.notAllowed); return done; }
  try {
    await editCatalogItem(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId, productId: product.id, changes,
      actorId: ctx.person.actor.identityId, source: "bot", now: ctx.now });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    await reply(ctx, error.code === "option_price_below_item_price" ? "سعر الحجم ده مينفعش يبقى أقل من سعر الصنف نفسه." : botText.failed);
    return done;
  }
  await finishWithPublish(ctx, doneText, publish, urgency);
  return done;
}

async function finishWithPublish(ctx: ActionContext, doneText: string, publish: boolean, urgency: "instant" | "batched"): Promise<void> {
  if (!publish) { await reply(ctx, `${doneText}. اتحفظ في المسودة، وتقدر تنشره من التطبيق.`); return; }
  if (!await botMay(ctx.db, ctx.person, "page:publish")) { await reply(ctx, `${doneText}. اتحفظ، بس النشر محتاج صلاحية من صاحب الكافيه.`); return; }
  const outcome: PublishOutcome = await ctx.publisher.publishCatalog(ctx.person, urgency);
  if (outcome.status === "published") await reply(ctx, `${doneText}، واتنشر.`);
  else if (outcome.status === "scheduled") await reply(ctx, `${doneText}. هنشره بعد شوية، لو عندك تعديل تاني ابعته.`);
  else if (outcome.status === "unchanged") await reply(ctx, `${doneText}.`);
  else await reply(ctx, `${doneText}، بس النشر وقع. التعديل محفوظ، وجرّب تنشر من التطبيق.`);
}

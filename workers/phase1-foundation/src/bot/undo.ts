// Owns the bot's Undo: for 30 minutes, a change the bot made (price, a choice's price, shown or hidden, name, a new
// item, sold out today) can be put back from its audit row, once, and only while the item still looks the way that
// change left it. A new item is hidden rather than deleted (deleting stays in the owner app). A change to the live page
// (an offer made, ended or extended, the loyalty settings, the opening hours, stopped orders, an announcement), to what the bot sends by itself or to its special menus is found here too, so "the last one" is the last of them all, and put back by its own
// file (LIVE_UNDO). Excludes recording the change (domain/catalog-item-edit.ts, actions.ts, confirmed-change.ts).
import { getCatalog } from "../domain/catalog";
import { editCatalogItem, type ItemFields } from "../domain/catalog-item-edit";
import { setProductSoldOut } from "../domain/catalog-sold-out";
import { DomainError } from "../domain/errors";
import { botMay } from "./links";
import { finishWithPublish, itemName } from "./actions";
import { ANNOUNCEMENT_POSTED, ANNOUNCEMENT_REMOVED, undoAnnouncement } from "./announcement-write";
import type { ActionContext } from "./chat";
import { LIVE_CHANGE_UNDO } from "./confirmed-change";
import { DEAL_EXTENDED, OFFER_EXTENDED, undoExtend } from "./extend-write";
import { HOURS_CHANGED, ORDERS_RESUMED, ORDERS_STOPPED, undoHours, undoStops } from "./hours-write";
import { LOYALTY_CHANGED, undoLoyalty } from "./loyalty-write";
import { NOTICES_CHANGED, undoNotices } from "./notice-write";
import { OFFER_ADDED, OFFER_ENDED, undoOffer } from "./offer-write";
import { SPECIAL_MENU_ADDED, SPECIAL_MENU_CHANGED, undoSpecialMenu } from "./special-menu-save";
import { botText } from "./texts";
import { TIMED_OFFER_ENDED, TIMED_OFFER_MADE, undoTimedOffer } from "./timed-offer-write";

export const UNDO_WINDOW_MS = 30 * 60_000;
/** Who puts back each change that is not to one item. */
const LIVE_UNDO: Readonly<Record<string, (ctx: ActionContext, row: AuditRow) => Promise<void>>> = { [OFFER_ADDED]: undoOffer, [OFFER_ENDED]: undoOffer, [DEAL_EXTENDED]: undoExtend, [OFFER_EXTENDED]: undoExtend,
  [TIMED_OFFER_MADE]: undoTimedOffer, [TIMED_OFFER_ENDED]: undoTimedOffer,
  [LOYALTY_CHANGED]: undoLoyalty, [SPECIAL_MENU_ADDED]: undoSpecialMenu, [SPECIAL_MENU_CHANGED]: undoSpecialMenu,
  [HOURS_CHANGED]: undoHours, [ORDERS_STOPPED]: undoStops, [ORDERS_RESUMED]: undoStops,
  [ANNOUNCEMENT_POSTED]: undoAnnouncement, [ANNOUNCEMENT_REMOVED]: undoAnnouncement, [NOTICES_CHANGED]: undoNotices };
const UNDOABLE = ["catalog.product.update", "catalog.product.create", "catalog.product.sold_out", ...Object.keys(LIVE_UNDO)];

interface AuditRow { id: string; operation: string; entity_id: string; metadata_json: string; created_at: string }
type Recorded = { source?: string; before?: (ItemFields & { optionsTrimmed?: boolean }) | null; after?: ItemFields & { optionsTrimmed?: boolean }; soldOut?: boolean };

function sameFields(current: ItemFields, recorded: ItemFields & { optionsTrimmed?: boolean }): boolean {
  const pick = (fields: ItemFields, withOptions: boolean) => JSON.stringify({ p: fields.priceMinor, v: fields.visible, t: fields.title, d: fields.description,
    ...(withOptions ? { o: fields.options } : {}) });
  return pick(current, !recorded.optionsTrimmed) === pick(recorded, !recorded.optionsTrimmed);
}

/** `which` is an audit id from an Undo button, or "latest" for /undo and "رجّع اللي فات". */
export async function undoBotChange(ctx: ActionContext, which: string): Promise<void> {
  const say = (text: string) => ctx.telegram.sendMessage(ctx.person.chatId, text);
  const row = await ctx.db.prepare(`SELECT a.id, a.operation, a.entity_id, a.metadata_json, a.created_at FROM audit_events a
    WHERE a.business_id=? AND a.operation IN (${UNDOABLE.map(() => "?").join(",")})
      AND json_extract(a.metadata_json,'$.source')='bot' ${which === "latest" ? "" : "AND a.id=?"}
      AND NOT EXISTS (SELECT 1 FROM audit_events u WHERE u.business_id=a.business_id AND u.operation IN ('catalog.product.undo','${LIVE_CHANGE_UNDO}') AND u.entity_id=a.id)
    ORDER BY a.created_at DESC LIMIT 1`)
    .bind(ctx.person.businessId, ...UNDOABLE, ...(which === "latest" ? [] : [which])).first<AuditRow>();
  if (!row) { await say(botText.undoNothing); return; }
  if (ctx.now.getTime() - Date.parse(row.created_at) > UNDO_WINDOW_MS) { await say(which === "latest" ? botText.undoNothing : botText.undoExpired); return; }
  const live = LIVE_UNDO[row.operation];
  if (live) return live(ctx, row);
  if (!await botMay(ctx.db, ctx.person, "catalog:products_edit")) { await say(botText.notAllowed); return; }
  const recorded = JSON.parse(row.metadata_json) as Recorded;
  const catalog = await getCatalog(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId });
  const product = catalog?.products.find((entry) => entry.id === row.entity_id);
  if (!product) { await say(botText.undoChangedSince); return; }
  const name = itemName(product);
  const markUndone = () => ctx.db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,'catalog.product.undo',?,'catalog_change',?,'succeeded',?,?)`)
    .bind(crypto.randomUUID(), ctx.person.actor.identityId, ctx.person.businessId, row.id, JSON.stringify({ source: "bot", productId: product.id }), ctx.now.toISOString()).run();

  if (row.operation === "catalog.product.sold_out") {
    if (!await botMay(ctx.db, ctx.person, "page:publish")) { await say(botText.notAllowed); return; }
    await setProductSoldOut(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId, productId: product.id, soldOut: !recorded.soldOut, now: ctx.now });
    await markUndone();
    await ctx.publisher.republishLive(ctx.person);
    await say(botText.undoDone(recorded.soldOut ? `${name}، ورجع متاح.` : `${name} خلصان تاني.`));
    return;
  }
  const current: ItemFields = { priceMinor: product.priceMinor, visible: product.visible, title: product.title, description: product.description ?? {}, options: product.options };
  if (!recorded.after || !sameFields(current, recorded.after)) { await say(botText.undoChangedSince); return; }
  let revision: number;
  try {
    if (row.operation === "catalog.product.create" || !recorded.before) {
      ({ catalog: { revision } } = await editCatalogItem(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId, productId: product.id,
        changes: [{ field: "visible", visible: false }], actorId: ctx.person.actor.identityId, source: "bot", now: ctx.now }));
    } else {
      const before = recorded.before;
      ({ catalog: { revision } } = await editCatalogItem(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId, productId: product.id,
        changes: [{ field: "restore", fields: { priceMinor: before.priceMinor, visible: before.visible, title: before.title, description: before.description,
          ...(before.optionsTrimmed ? {} : { options: before.options }) } }], actorId: ctx.person.actor.identityId, source: "bot", now: ctx.now }));
    }
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    await say(botText.failed);
    return;
  }
  await markUndone();
  await finishWithPublish(ctx, botText.undoDone(row.operation === "catalog.product.create" ? `${name}: اتخفى من المنيو` : `${name} زي ما كان`), true, "batched", undefined, revision);
}

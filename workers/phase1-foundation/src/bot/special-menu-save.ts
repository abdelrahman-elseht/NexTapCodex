// Owns the confirmed write of a special menu and its Undo: the permission and the revision check of the owner app's menu save
// (domain/catalog.ts saveCatalog, which also checks the plan, the 20 times, names and hours), one audit row, and the publish queue. Undo
// takes the menu out exactly, and refuses when any of the menu's times changed since. Excludes what is asked and shown (special-menu.ts).
import { saveCatalog, type Catalog } from "../domain/catalog";
import { loadEditableCatalog } from "../domain/catalog-item-edit";
import { DomainError } from "../domain/errors";
import { allDayMarks, menuTimesPrint, withoutSpecialMenu, withSpecialMenu } from "../domain/special-menu-edit";
import { finishWithPublish } from "./actions";
import { reply, type ActionContext } from "./chat";
import { LIVE_CHANGE_UNDO, recordChange } from "./confirmed-change";
import { botMay } from "./links";
import { hasOtherUnpublishedEdits } from "./publish-queue";
import type { SpecialPlan } from "./special-menu-preview";
import { specialText as words } from "./special-menu-texts";
import { botText } from "./texts";

export const SPECIAL_MENU_ADDED = "telegram.special_menu.add";
/** What the owner app's menu save asks for (routes/owner-catalog.ts). */
export const MENU_CAPABILITY = "catalog:products_edit";

const REFUSALS: Readonly<Record<string, string>> = { feature_not_entitled: words.notInPlan, catalog_not_entitled: botText.catalogNotInPlan, linked_catalog_is_read_only: words.linked };
/** The line for a refused read or write of the menu; anything else that failed is thrown on. */
export function refusalOf(error: unknown): string {
  if (!(error instanceof DomainError)) throw error;
  return REFUSALS[error.code] ?? (error.status === 409 ? botText.changedMeanwhile : botText.failed);
}

/** `catalog` is the one the confirmation was made from: a save in the app since then is a refusal, never written over. */
export async function addSpecialMenu(ctx: ActionContext, catalog: Catalog, { time, on, place }: SpecialPlan, publish: boolean): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, MENU_CAPABILITY)) return reply(ctx, botText.notAllowed);
  const id = crypto.randomUUID().slice(0, 18);
  let saved: Catalog;
  try { saved = await save(ctx, catalog, withSpecialMenu(catalog, { ...time, id }, on, place)); } catch (error) { return reply(ctx, refusalOf(error)); }
  const auditId = await recordChange(ctx, SPECIAL_MENU_ADDED, "menu_time", id, { allDay: allDayMarks(catalog, on), print: await menuTimesPrint(saved) });
  await finishWithPublish(ctx, words.done(time.name.ar ?? ""), publish, "batched", auditId, saved.revision);
}

const save = (ctx: ActionContext, catalog: Catalog, menu: ReturnType<typeof withSpecialMenu>) => saveCatalog(ctx.db, { ...menu, businessId: ctx.person.businessId, pageId: ctx.person.pageId,
  expectedRevision: catalog.revision, updatedAt: ctx.now.toISOString() });

export async function undoSpecialMenu(ctx: ActionContext, row: { id: string; entity_id: string; metadata_json: string }): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, MENU_CAPABILITY)) return reply(ctx, botText.notAllowed);
  const { allDay, print } = JSON.parse(row.metadata_json) as { allDay: string; print: string };
  let saved: Catalog, name: string, others: boolean;
  try {
    const catalog = await loadEditableCatalog(ctx.db, ctx.person);
    if (await menuTimesPrint(catalog) !== print) return reply(ctx, words.changedSince);
    name = catalog.menuTimes!.find((time) => time.id === row.entity_id)!.name.ar ?? "";
    others = await hasOtherUnpublishedEdits({ DB: ctx.db }, ctx.person.pageId, catalog);
    saved = await save(ctx, catalog, withoutSpecialMenu(catalog, row.entity_id, allDay));
  } catch (error) { return reply(ctx, refusalOf(error)); }
  await recordChange(ctx, LIVE_CHANGE_UNDO, "telegram_live_change", row.id, {});
  // edits made in the app, and a menu that was saved without publishing, stay the owner's to publish
  await finishWithPublish(ctx, words.undone(name), !others, "batched", undefined, saved.revision);
}

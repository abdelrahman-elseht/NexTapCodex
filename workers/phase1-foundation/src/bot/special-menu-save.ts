// Owns the confirmed write of a special menu, new or changed, and its Undo: the permission and the revision check of the owner app's menu save
// (domain/catalog.ts saveCatalog, which also checks the plan, the 20 times, names and hours), one audit row, and the publish queue. Undo puts
// the menu back exactly, and refuses when any of the menu's times changed since. Excludes what is asked and shown (special-menu.ts,
// special-menu-manage.ts) and what each change is (domain/special-menu-edit.ts, special-menu-change.ts).
import { saveCatalog, type Catalog } from "../domain/catalog";
import { loadEditableCatalog } from "../domain/catalog-item-edit";
import { DomainError } from "../domain/errors";
import { MAX_MENU_TIMES } from "../domain/menu-times";
import { changedSpecialMenu, menusBefore, restoredMenus, type MenusBefore } from "../domain/special-menu-change";
import { allDayMarks, menuTimesPrint, withoutSpecialMenu, withSpecialMenu, type EditedMenu } from "../domain/special-menu-edit";
import { finishWithPublish } from "./actions";
import { reply, type ActionContext } from "./chat";
import { LIVE_CHANGE_UNDO, recordChange } from "./confirmed-change";
import { botMay } from "./links";
import { hasOtherUnpublishedEdits } from "./publish-queue";
import { shownName, type SpecialPlan } from "./special-menu-preview";
import { specialText as words } from "./special-menu-texts";
import { botText } from "./texts";

export const SPECIAL_MENU_ADDED = "telegram.special_menu.add";
/** A change, an end or a use again of one there was. */
export const SPECIAL_MENU_CHANGED = "telegram.special_menu.change";
/** What the owner app's menu save asks for (routes/owner-catalog.ts). */
export const MENU_CAPABILITY = "catalog:products_edit";
/** An audit row holds 4 KB, its source included. */
const MAX_RECORDED = 4_000;

const REFUSALS: Readonly<Record<string, string>> = { feature_not_entitled: words.notInPlan, catalog_not_entitled: botText.catalogNotInPlan, linked_catalog_is_read_only: words.linked };
/** The line for a refused read or write of the menu; anything else that failed is thrown on. */
export function refusalOf(error: unknown): string {
  if (!(error instanceof DomainError)) throw error;
  return REFUSALS[error.code] ?? (error.status === 409 ? botText.changedMeanwhile : botText.failed);
}

const save = (ctx: ActionContext, catalog: Catalog, menu: EditedMenu) => saveCatalog(ctx.db, { ...menu, businessId: ctx.person.businessId, pageId: ctx.person.pageId,
  expectedRevision: catalog.revision, updatedAt: ctx.now.toISOString() });

/** `catalog` is the one the confirmation was made from: a save in the app since then is a refusal, never written over. */
async function confirmed(ctx: ActionContext, catalog: Catalog, menu: EditedMenu, publish: boolean, { operation, id, done, recorded }: { operation: string; id: string; done: string; recorded: (saved: Catalog) => Record<string, unknown> }): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, MENU_CAPABILITY)) return reply(ctx, botText.notAllowed);
  let saved: Catalog;
  try { saved = await save(ctx, catalog, menu); } catch (error) { return reply(ctx, refusalOf(error)); }
  const print = await menuTimesPrint(saved), metadata = { ...recorded(saved), print }, fits = new TextEncoder().encode(JSON.stringify(metadata)).byteLength <= MAX_RECORDED;
  const auditId = await recordChange(ctx, operation, "menu_time", id, fits ? metadata : { print });
  await finishWithPublish(ctx, done, publish, "batched", fits ? auditId : undefined, saved.revision);
}

export async function addSpecialMenu(ctx: ActionContext, catalog: Catalog, { time, on, place }: SpecialPlan, publish: boolean): Promise<void> {
  const id = crypto.randomUUID().slice(0, 18);
  await confirmed(ctx, catalog, withSpecialMenu(catalog, { ...time, id }, on, place), publish, { operation: SPECIAL_MENU_ADDED, id, done: words.done(shownName(time)), recorded: () => ({ allDay: allDayMarks(catalog, on) }) });
}

/** Saves a change of the menu `id`, whatever it is, with what puts it back. */
export async function saveMenuChange(ctx: ActionContext, catalog: Catalog, id: string, menu: EditedMenu, done: string, publish: boolean): Promise<void> {
  if (menu.menuTimes.length > MAX_MENU_TIMES) return reply(ctx, words.tooMany(MAX_MENU_TIMES));
  await confirmed(ctx, catalog, menu, publish, { operation: SPECIAL_MENU_CHANGED, id, done, recorded: (saved) => ({ before: menusBefore(catalog, saved) }) });
}

export async function changeSpecialMenu(ctx: ActionContext, catalog: Catalog, { time, on, place, base, again }: SpecialPlan, publish: boolean): Promise<void> {
  const { id } = base!;
  await saveMenuChange(ctx, catalog, id, changedSpecialMenu(catalog, { ...time, id }, on, place), (again ? words.usedAgain : words.changed)(shownName(time)), publish);
}

export async function undoSpecialMenu(ctx: ActionContext, row: { id: string; entity_id: string; metadata_json: string }): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, MENU_CAPABILITY)) return reply(ctx, botText.notAllowed);
  const { allDay, before, print } = JSON.parse(row.metadata_json) as { allDay?: string; before?: MenusBefore; print: string };
  let saved: Catalog, name: string, others: boolean;
  try {
    const catalog = await loadEditableCatalog(ctx.db, ctx.person);
    if (await menuTimesPrint(catalog) !== print) return reply(ctx, words.changedSince);
    if (!before && allDay === undefined) return reply(ctx, words.tooBigToUndo);
    others = await hasOtherUnpublishedEdits({ DB: ctx.db }, ctx.person.pageId, catalog);
    saved = await save(ctx, catalog, before ? restoredMenus(catalog, before) : withoutSpecialMenu(catalog, row.entity_id, allDay!));
    name = shownName((before ? saved : catalog).menuTimes!.find((time) => time.id === row.entity_id)!);
  } catch (error) { return reply(ctx, refusalOf(error)); }
  await recordChange(ctx, LIVE_CHANGE_UNDO, "telegram_live_change", row.id, {});
  // edits made in the app, and a menu that was saved without publishing, stay the owner's to publish
  await finishWithPublish(ctx, (before ? words.restored : words.undone)(name), !others, "batched", undefined, saved.revision);
}

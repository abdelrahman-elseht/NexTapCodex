// Owns the rules of the "people" screen of the new setup, with no drawing and no requests: what is typed and not sent yet
// (kept in this browser; never a PIN), what an edit of a person sends and what its Undo sends, how many of each job the
// plan leaves room for, the table chips, and the role a helper's grants read as.
import { formatTableList, storedTables } from "@/workers/phase1-foundation/src/domain/pager-tables";
import type { Cashier, Role } from "../../loyalty-parts/staff-shared";
import { standing, type Role as HelperRole } from "../../team/model";

export type AddTyped = { name: string; role: Role | null; tables: string };
export type EditTyped = { name: string; role: Role; tables: string };
/** `from` is the person as they were when typing began: a person changed elsewhere since is never written over. */
export type Edit = { typed: EditTyped; from: EditTyped };
export type Typed = { add?: AddTyped | undefined; edits?: Record<string, Edit> | undefined; invite?: string | undefined };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const typedKey = (businessId: string, pageId: string) => `nextap.owner.setup.people.${businessId}.${pageId}`;

export function readTyped(store: Store | null, key: string): Typed {
  try {
    const saved = JSON.parse(store?.getItem(key) ?? "null") as Typed | null;
    return saved && typeof saved === "object" ? saved : {};
  } catch { return {}; }
}

export function writeTyped(store: Store | null, key: string, typed: Typed): void {
  const add = typed.add && (typed.add.name || typed.add.tables) ? typed.add : undefined;
  const edits = typed.edits && Object.keys(typed.edits).length ? typed.edits : undefined;
  const invite = typed.invite?.trim() ? typed.invite : undefined;
  try {
    if (add || edits || invite) store?.setItem(key, JSON.stringify({ add, edits, invite })); else store?.removeItem(key);
  } catch { /* storage refused: it lasts as long as the screen */ }
}

export const asTyped = (person: Cashier): EditTyped => ({ name: person.name, role: person.role, tables: person.tables ?? "" });
const same = (a: EditTyped, b: EditTyped) => a.name === b.name && a.role === b.role && a.tables === b.tables;

/** What was typed for this person and still stands: nothing when they changed elsewhere since, or already hold it. */
export function standingEdit(edit: Edit | undefined, person: Cashier): EditTyped | null {
  if (!edit || !same(edit.from, asTyped(person)) || same(edit.typed, edit.from)) return null;
  return edit.typed;
}

export type Change = { name?: string; role?: Role; tables?: string | null };

/** What an edit sends and what puts it back; null when it changes nothing. An emptied name is not sent. */
export function changeOf(person: Cashier, typed: EditTyped, withTables: boolean): { send: Change; before: Change } | null {
  const send: Change = {}, before: Change = {};
  const name = typed.name.trim();
  if (name && name !== person.name) { send.name = name; before.name = person.name; }
  if (typed.role !== person.role) { send.role = typed.role; before.role = person.role; }
  const tables = typed.tables.trim() || null;
  if (withTables && tables !== (person.tables ?? null)) { send.tables = tables; before.tables = person.tables ?? null; }
  return Object.keys(send).length ? { send, before } : null;
}

/** The jobs already taken on a plan with one cashier and one manager; none on a plan with more staff. */
export function takenJobs(active: readonly Cashier[], extras: boolean): Role[] {
  return extras ? [] : (["cashier", "manager"] as const).filter((role) => active.some((one) => one.role === role));
}

/** The job the add window starts on: a free one, and the manager once a cashier is there and no manager is. */
export function firstJob(active: readonly Cashier[], extras: boolean): Role {
  const taken = takenJobs(active, extras);
  if (taken.includes("cashier")) return "manager";
  return !extras && !taken.includes("manager") && active.length ? "manager" : "cashier";
}

/** More chips than this would be a wall: the tables are then typed. */
export const CHIP_LIMIT = 40;

/** The longest name the box takes, as the Staff tab's. */
export const NAME_LIMIT = 40;

/** How many table chips to draw: the café's own number, or eight (eight more per press of "More") when it has none; a
 *  table already chosen is always among them. */
export function chipCount(text: string, count: number | null, more: number): number {
  const top = Math.max(0, ...(storedTables(text || null) ?? []));
  return count !== null ? Math.max(count, top) : Math.min(CHIP_LIMIT, Math.max(8 * (more + 1), top));
}


export function toggleTable(text: string, table: number): string {
  const now = new Set(storedTables(text || null) ?? []);
  if (now.has(table)) now.delete(table); else now.add(table);
  return formatTableList([...now]);
}

export const hasTable = (text: string, table: number): boolean => (storedTables(text || null) ?? []).includes(table);

export const emailOk = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

/** The ready-made role a helper's grants are, fully or with a few switched off; "custom" or "none" otherwise. */
export function helperRole(grants: readonly string[]): { role: HelperRole | "custom" | "none"; off: number } {
  const now = standing(grants);
  return now.kind === "none" || now.kind === "custom" ? { role: now.kind, off: 0 } : { role: now.kind, off: now.off };
}

export const initial = (text: string) => (Array.from(text.trim())[0] ?? "").toLocaleUpperCase();

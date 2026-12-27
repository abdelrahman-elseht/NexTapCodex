// Editor markers for the owner preview of the bound site page: data-edit-section, data-edit-item, "+ Add" cards, and sample flags.
// Owns the marker attributes and their rules. Every helper returns an empty string on the public page, so public markup is unchanged.
// Excludes the catalog markers (public/profile-assets/site/editor-marks.js tags those in the browser) and the bridge (public/profile-assets/editor/editor-bridge.js).
// Attribute contract: the owner app reads section ids and item indexes from the bridge messages (apps/owner/screens/live-editor/bridge-messages.ts).

export interface EditorMarks {
  on: boolean;
  /** The preview draws the page as guests see it: no "+ Add" cards, and no band with nothing in it. */
  asGuests?: boolean;
  /** Sections that show sample content. */
  samples: ReadonlySet<string>;
  /** Sections the owner hid; they stay in the editor, dimmed, so they can be shown again. */
  hidden: ReadonlySet<string>;
}

export const publicMarks: EditorMarks = { on: false, samples: new Set(), hidden: new Set() };

/** Attributes that make a section editable. Use inside an opening tag, after the tag name. */
export function sectionAttrs(marks: EditorMarks, id: string, movable = false): string {
  if (!marks.on) return "";
  return ` data-edit-section="${id}"`
    + (movable ? ' data-edit-movable="true"' : "")
    + (marks.hidden.has(id) ? ' data-edit-hidden="true"' : "")
    + (marks.samples.has(id) ? ' data-edit-sample="true"' : "");
}

/** The owner can add from the page itself, so a band with nothing in it stays too. Never on the public page. */
export function offersAdding(marks: EditorMarks): boolean {
  return marks.on && !marks.asGuests;
}

/** The list index of one item, matching the profile model array the owner edits. */
export function itemAttr(marks: EditorMarks, index: number): string {
  return marks.on ? ` data-edit-item="${index}"` : "";
}

/** A "+ Add" card at the end of a list. className gives the card its size inside the list (carousel, row or column). */
export function addCard(marks: EditorMarks, className: string): string {
  if (!offersAdding(marks)) return "";
  return `<div class="nextap-editor-add-card ${className}" role="button" aria-label="Add" data-editor-action="add"><span>+ Add</span></div>`;
}

/** The html attributes of the page drawn as guests see it: no examples, only the names of the parts with nothing in them
 *  (read by public/profile-assets/editor/editor-bridge.js). */
export const guestAttrs = (empty: Iterable<string>, noProducts: boolean) =>
  ` data-edit-real="true" data-edit-samples="${[...empty, ...(noProducts ? ["catalog-products", "catalog-categories"] : [])].join(" ")}"`;

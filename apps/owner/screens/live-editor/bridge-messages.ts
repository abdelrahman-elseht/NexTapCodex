// Owns the parent-side shape and validation of postMessage events from the preview bridge (see scratchpad editor-contract).
// Excludes message dispatch to screens, origin checks (done by the preview frame), and the bridge implementation itself.

export type PreviewRect = { x: number; y: number; width: number; height: number };

export type PreviewPanel = "home" | "catalog" | "cart";
export type SelectContext = { category?: string };
/** One editable section as the preview reports it on ready. `sample` is true while the section shows example content. */
export type PreviewSectionState = { id: string; sample: boolean };

export type BridgeMessage =
  | { type: "nextap-editor:ready"; panel: PreviewPanel | null; sections: PreviewSectionState[] }
  | { type: "nextap-editor:select"; section: string; item: number | string | null; action: "edit" | "add"; rect: PreviewRect; context: SelectContext | null }
  /** `past`: for a move, the part it moves past (the next one the owner can see in that direction). */
  | { type: "nextap-editor:section"; section: string; action: "hide" | "show" | "move-up" | "move-down"; past?: string }
  /** Another tab of the page's bottom bar is open. */
  | { type: "nextap-editor:panel"; panel: PreviewPanel };

/** A day and hour on the café's clock; a minute past 1440 is in the next day. */
export type PreviewMoment = { date: string; minute: number };
/** What the owner app posts to the preview: a tab to open again after a reload, the parts' order and which are hidden,
 *  "nothing is pressed any more", or (Customer view) the moment to show the menu at, null for the real clock. */
export type PreviewCommand =
  | { type: "nextap-editor:panel"; panel: PreviewPanel }
  | { type: "nextap-editor:arrange"; order: string[]; hidden: string[] }
  | { type: "nextap-editor:unpick" }
  | { type: "nextap-editor:menu-at"; at: PreviewMoment | null };

const SECTION_ACTIONS = ["hide", "show", "move-up", "move-down"] as const;
const PANELS = ["home", "catalog", "cart"] as const;

function panelOf(value: unknown): PreviewPanel | null {
  return (PANELS as readonly unknown[]).includes(value) ? (value as PreviewPanel) : null;
}

/** Only category ids are passed as context today; anything else is dropped so the parser stays strict. */
function contextOf(value: unknown): SelectContext | null {
  if (!isRecord(value)) return null;
  return typeof value.category === "string" && value.category.length > 0 ? { category: value.category } : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRect(value: unknown): value is PreviewRect {
  return isRecord(value) && [value.x, value.y, value.width, value.height].every((n) => typeof n === "number" && Number.isFinite(n));
}

/** Returns a typed bridge message, or null for anything that is not a known editor event. */
export function parseBridgeMessage(data: unknown): BridgeMessage | null {
  if (!isRecord(data) || typeof data.type !== "string") return null;
  if (data.type === "nextap-editor:ready") {
    const sections = Array.isArray(data.sections)
      ? data.sections.flatMap((entry): PreviewSectionState[] => (isRecord(entry) && typeof entry.id === "string" ? [{ id: entry.id, sample: entry.sample === true }] : []))
      : [];
    return { type: "nextap-editor:ready", panel: panelOf(data.panel), sections };
  }
  if (data.type === "nextap-editor:panel") {
    const panel = panelOf(data.panel);
    return panel ? { type: "nextap-editor:panel", panel } : null;
  }
  if (typeof data.section !== "string" || data.section.length === 0) return null;
  if (data.type === "nextap-editor:select") {
    const item = data.item;
    // A number is a profile list index; a string is a catalog product or category id.
    const validItem = item === null || (typeof item === "number" && Number.isInteger(item) && item >= 0) || (typeof item === "string" && item.length > 0);
    const action = data.action;
    if (!validItem || (action !== "edit" && action !== "add") || !isRect(data.rect)) return null;
    return { type: "nextap-editor:select", section: data.section, item, action, rect: data.rect, context: contextOf(data.context) };
  }
  if (data.type === "nextap-editor:section") {
    if (!(SECTION_ACTIONS as readonly unknown[]).includes(data.action)) return null;
    const past = typeof data.past === "string" && data.past.length > 0 ? { past: data.past } : {};
    return { type: "nextap-editor:section", section: data.section, action: data.action as (typeof SECTION_ACTIONS)[number], ...past };
  }
  return null;
}

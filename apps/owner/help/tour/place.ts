// Geometry of the dimmed page: where the hole, the blocked areas and the bubble go. Viewport pixels, no DOM.
export interface Box { top: number; left: number; width: number; height: number }
/** The part of the screen between the page's top bar and the lesson bar (or the keyboard). */
export interface Area { top: number; bottom: number; width: number; /** Nothing is drawn above this: a label that always shows. Else the bubble may sit on the dimmed top bar. */ ceiling?: number | undefined }
export interface Size { width: number; height: number }

export const HOLE_PAD = 6;
export const GAP = 12;
const EDGE = 12;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** The control plus a little air, cut at the lesson bar. A list taller than the screen is also cut at the page's top bar,
 *  which then stays dimmed; a control inside that bar is left whole. */
export function holeFor(target: Box, area: Area): Box {
  const top = Math.max(target.top - HOLE_PAD, target.height > area.bottom - area.top ? area.top : 0);
  const left = Math.max(target.left - HOLE_PAD, 0);
  return {
    top, left,
    width: Math.max(Math.min(target.left + target.width + HOLE_PAD, area.width) - left, 0),
    height: Math.max(Math.min(target.top + target.height + HOLE_PAD, area.bottom) - top, 0),
  };
}

/** The rectangles that take every tap outside the hole. Without a hole (a page tour) one covers everything. */
export function blockers(width: number, height: number, hole: Box | null): Box[] {
  if (!hole) return [{ top: 0, left: 0, width, height }];
  const bottom = hole.top + hole.height;
  const right = hole.left + hole.width;
  return [
    { top: 0, left: 0, width, height: hole.top },
    { top: bottom, left: 0, width, height: Math.max(height - bottom, 0) },
    { top: hole.top, left: 0, width: hole.left, height: hole.height },
    { top: hole.top, left: right, width: Math.max(width - right, 0), height: hole.height },
  ];
}

export interface Placement { top: number; left: number; arrow: "up" | "down" | null; arrowLeft: number; offScreen: boolean }

/** Below the control when it fits, else above; never over the control or under the bar. A control scrolled out of view
 *  gets the bubble at that edge, without an arrow. `above` asks for the other side first: after a failure the app's own
 *  error is under the control. */
export function place(target: Box, bubble: Size, area: Area, above = false): Placement {
  const width = Math.min(bubble.width, area.width - 2 * EDGE);
  const center = target.left + target.width / 2;
  const left = clamp(center - width / 2, EDGE, area.width - EDGE - width);
  const arrowLeft = clamp(center - left, 20, width - 20);
  const bottom = target.top + target.height;
  const lowest = area.bottom - bubble.height - GAP;
  const fixed = (top: number, offScreen: boolean): Placement => ({ top, left, arrow: null, arrowLeft, offScreen });
  if (bottom <= area.top) return fixed(area.top + GAP, true);
  if (target.top >= area.bottom) return fixed(lowest, true);
  const under: Placement | null = bottom + GAP + bubble.height <= area.bottom ? { top: bottom + GAP, left, arrow: "up", arrowLeft, offScreen: false } : null;
  const over: Placement | null = target.top - GAP - bubble.height >= (area.ceiling ?? 0) ? { top: target.top - GAP - bubble.height, left, arrow: "down", arrowLeft, offScreen: false } : null;
  const fits = above ? over ?? under : under ?? over;
  if (fits) return fits;
  // A target that fills the screen: over the dimmed top bar when the bubble fits there, so no row is covered;
  // otherwise the side with more room.
  if (bubble.height <= area.top && !area.ceiling) return fixed(Math.max(area.top - bubble.height - 4, 0), false);
  return fixed(target.top - area.top > area.bottom - bottom ? area.top : Math.max(lowest, 0), false);
}

/** How far to scroll so the control is in view with room for the bubble; 0 when it already is. */
export function scrollDelta(target: Box, bubbleHeight: number, area: Area, above = false): number {
  const bottom = target.top + target.height;
  if (above && bubbleHeight + GAP + target.height <= area.bottom - area.top) {
    return target.top - GAP - bubbleHeight >= area.top && bottom <= area.bottom ? 0 : Math.round(target.top - (area.top + bubbleHeight + GAP));
  }
  const roomBelow = bottom + GAP + bubbleHeight <= area.bottom;
  const roomAbove = target.top - GAP - bubbleHeight >= (area.ceiling ?? 0);
  if (target.top >= area.top && bottom <= area.bottom && (roomBelow || roomAbove)) return 0;
  const pair = target.height + GAP + bubbleHeight;
  const wanted = pair <= area.bottom - area.top
    ? area.top + (area.bottom - area.top - pair) / 2
    // A long list: the bubble goes above it and the list runs under the bar.
    : Math.max(area.top, bubbleHeight + GAP + 4);
  return Math.round(target.top - wanted);
}

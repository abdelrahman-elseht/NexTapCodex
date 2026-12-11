// One light tap for a few key presses in the owner app (same idea as the
// customer page, catalog.js). Android: navigator.vibrate(10) inside the click.
// iPhone has no vibrate; from iOS 26.5 only a real finger tap on a switch (or
// its label) gives the system tick, so <TapHit /> lays a clear label holding a
// hidden switch over its button. The label stops its own click, and the switch
// change clicks the button once, so the button's handler runs exactly once.
// It inherits pointer-events:none from a disabled Button. Not used in pager-sw.js.
import type { ChangeEvent, MouseEvent } from "react";

export const tap = () => navigator.vibrate?.(10);

const fill = { position: "absolute", inset: 0, borderRadius: "inherit" } as const;

export function TapHit() {
  if (typeof navigator === "undefined" || "vibrate" in navigator) return null;
  return (
    <label aria-hidden="true" style={fill} onClick={(e: MouseEvent) => e.stopPropagation()}>
      <input
        type="checkbox"
        {...{ switch: "" }}
        tabIndex={-1}
        style={{ position: "absolute", top: 0, left: 0, margin: 0, opacity: 0, pointerEvents: "none" }}
        onChange={(e: ChangeEvent<HTMLInputElement>) => e.currentTarget.closest("button")?.click()}
      />
    </label>
  );
}

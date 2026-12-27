// Owns moving and hiding parts from the pressed page: each press changes the page at once and saves it privately, the last
// one can be undone, and the preview is told the new order instead of loading again.
// Excludes what is drawn in the preview (the editor bridge), the screen's header and Undo line (arrange-bar.tsx) and saving
// itself (../use-profile-draft.ts).
import { useEffect, useRef, useState, type RefObject } from "react";
import type { PreviewPanel } from "../bridge-messages";
import { followDone } from "../editors/done-result";
import { orderedMovableIds } from "../model-updates";
import type { PreviewHandle } from "../preview-frame";
import type { ProfileModel } from "../profile-model";
import type { SaveStatus } from "../use-profile-draft";
import { arranged, contentKey, restored, type ArrangeAction, type Arrangement } from "./arrange-model";

export type LastMove = { section: string; action: ArrangeAction; undone: boolean };

const UNDO_MS = 8_000;

export function useArrange({ frame, model, status, update }: {
  frame: RefObject<PreviewHandle | null>;
  model: ProfileModel | null;
  status: SaveStatus;
  /** Saves a change made to the page as it is now; true when the server took it. */
  update: (change: (model: ProfileModel) => ProfileModel) => Promise<boolean>;
}) {
  const [panel, setPanel] = useState<PreviewPanel>("home");
  const [last, setLast] = useState<LastMove | null>(null);
  const before = useRef<Arrangement>({});
  // Counts the preview's loads: each one is told the order again, in case a save had not reached the server yet.
  const [loads, setLoads] = useState(0);
  const latest = useRef(model);
  latest.current = model;
  /** What the preview was last loaded with, apart from order and hidden parts. */
  const drawn = useRef<string | null>(null);
  if (model && drawn.current === null) drawn.current = contentKey(model);

  // The Undo line goes after a while, so it does not stay over the page. A failed save keeps it.
  useEffect(() => {
    if (!last || status === "error") return;
    const timer = window.setTimeout(() => setLast(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [last, status === "error"]);

  const order = model ? orderedMovableIds(model).join(" ") : "";
  const hidden = (model?.hiddenSections ?? []).join(" ");
  useEffect(() => {
    if (model) frame.current?.post({ type: "nextap-editor:arrange", order: order.split(" "), hidden: hidden ? hidden.split(" ") : [] });
  }, [order, hidden, loads]);

  function press(section: string, action: ArrangeAction, past?: string) {
    const current = latest.current;
    if (!current || arranged(current, section, action, past) === current) return;
    before.current = { sectionOrder: current.sectionOrder, hiddenSections: current.hiddenSections };
    setLast({ section, action, undone: false });
    // Told like a window's Done, under the bar, so a lesson knows the change was saved.
    followDone(update((now) => arranged(now, section, action, past)), "page.toolbar");
  }

  function undo() {
    if (!last || last.undone) return;
    const was = before.current;
    setLast({ ...last, undone: true });
    followDone(update((now) => restored(now, was)), "page.toolbar");
  }

  return {
    panel,
    last,
    press,
    undo,
    forget: () => setLast(null),
    /** The preview finished loading and reports its open tab. */
    ready(open: PreviewPanel | null) {
      setPanel(open ?? "home");
      setLoads((count) => count + 1);
    },
    switched(open: PreviewPanel) {
      setPanel(open);
      setLast(null);
    },
    /** True when the preview must load again to show the page as saved; false when only the order or a hidden part changed,
     *  which it already shows. */
    needsLoad(): boolean {
      const now = latest.current ? contentKey(latest.current) : null;
      const same = now !== null && now === drawn.current;
      drawn.current = now;
      return !same;
    },
  };
}

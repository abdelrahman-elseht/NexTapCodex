// Owns the order types and times for the "ways" and "bill" screens: the built Ordering screen's own read and write
// (GET and PUT /order-modes), fitted to the setup, which keeps the page draft and saves it only when a part ends, so what
// was just written is also put into that draft and a later save cannot bring the old value back. Excludes the screens.
import { useCallback, useRef } from "react";
import { useOrderModes, type DraftWrites } from "../../live-editor/ordering/use-order-modes";
import { ORDER_MODES, type OrderMode } from "../../live-editor/editors/order-times-model";
import type { OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";
import { useSetup } from "../step";

type Saved = { orderModes: OrderMode[]; orderTimes: OrderTimes };
const nothing = () => undefined;

export function useOrderWays() {
  const { ctx, draft, update } = useSetup();
  const writes: DraftWrites = {
    flush: () => draft.flush(), savedRevision: draft.savedRevision, adoptDraftRevision: draft.adoptDraftRevision,
    reload: draft.refresh, carryOrderTypes: draft.carryOrderTypes, orderTypesSent: draft.orderTypesSent,
  };
  const modes = useOrderModes(ctx, writes, nothing);
  const now = useRef<Saved>({ orderModes: [], orderTimes: {} });
  now.current = { orderModes: modes.orderModes, orderTimes: modes.orderTimes };
  const last = useRef<Promise<boolean>>(Promise.resolve(true));

  const change = useCallback((patch: Partial<Saved>) => {
    now.current = { ...now.current, ...patch };
    const sent = modes.change(patch).then((ok) => {
      if (ok) update((model) => ({ ...model, orderModes: now.current.orderModes, orderTimes: now.current.orderTimes }));
      return ok;
    });
    last.current = sent;
    return sent;
  }, [modes.change, update]);

  const offered = ORDER_MODES.filter((mode) => modes.data?.presetOrderModes.includes(mode));
  return {
    data: modes.data, offered, on: offered.filter((mode) => modes.orderModes.includes(mode)), times: modes.orderTimes,
    change, state: modes.state, loadError: modes.loadError, reload: modes.reload,
    /** Whether the last change was taken. */
    saved: () => last.current,
  };
}

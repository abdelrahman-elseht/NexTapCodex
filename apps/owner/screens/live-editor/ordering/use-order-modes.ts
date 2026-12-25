// Owns the order types and their times on the ordering screens: one read of GET /order-modes, and each change written with
// PUT /order-modes, one at a time and after the screen's other saves, so none is fenced out by another; as the page is
// closed or hidden a change that waits leaves at once (../page-closing.ts). Excludes what is
// asked (ordering-screen.tsx, times-screen.tsx) and the times' working out (../editors/order-times-model.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { OwnerConflictError, ownerGet, ownerPut, ownerRequestErrorCode } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { orderModesPart } from "@/workers/phase1-foundation/src/domain/content-print";
import { ownerStopsSource } from "@/apps/owner/order-stops/sources";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import type { OrderStops } from "@/workers/phase1-foundation/src/domain/order-stops";
import { parseOrderTimes, type OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";
import { pick, type Locale } from "../copy";
import type { EditorContext } from "../editors/photo-picker";
import { createLeavingQueue, sendNoted, usePageClosing } from "../page-closing";
import type { SaveState } from "../question-screen/question-screen";
import { createSavesOnWay } from "../saves-on-way";
import type { Mode } from "./charges";

export type DraftWrites = {
  /** Resolves when the screen's waiting saves are done. */
  flush: () => Promise<void>;
  /** The draft revision the server holds, as far as this screen knows. */
  savedRevision: () => number;
  adoptDraftRevision: (revision: number, patch: { orderModes: Mode[]; orderTimes: OrderTimes }) => void;
  /** Reads the page again after another phone changed it. */
  reload: () => Promise<void>;
};

type Saved = { orderModes: Mode[]; orderTimes: OrderTimes };

/** How soon before the page goes a browser may cut a save off with no answer. */
const CUT_MS = 2000;

export function useOrderModes(ctx: EditorContext, writes: DraftWrites, onSaved: () => void) {
  const { businessId, pageId, locale } = ctx;
  const [data, setData] = useState<OwnerOrderModes | null>(null);
  const [saved, setSaved] = useState<Saved>({ orderModes: [], orderTimes: {} });
  const [stops, setStops] = useState<OrderStops>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>({ status: "idle" });
  const [queue] = useState(createLeavingQueue);
  const [onWay] = useState(createSavesOnWay);
  const closing = usePageClosing(queue.push);
  const wanted = useRef<Saved>(saved);
  const stored = useRef<Saved>(saved);
  // A save cut off with no answer as the page was leaving: what is sent on the way out still carries it.
  const cut = useRef<{ saved: Saved; at: number } | null>(null);
  const writesRef = useRef(writes);
  writesRef.current = writes;

  const read = useCallback(async () => {
    setLoadError(null);
    try {
      const value = await ownerGet<OwnerOrderModes>(businessId, pageId, "/order-modes");
      const next = { orderModes: value.orderModes as Mode[], orderTimes: value.orderTimes };
      wanted.current = stored.current = next;
      onWay.forget();
      setData(value);
      setSaved(next);
    } catch (error) {
      setLoadError(asError(error).message);
    }
  }, [businessId, pageId, onWay]);

  useEffect(() => {
    void read();
    let cancelled = false;
    // Only for the "Stopped" mark; a page that cannot stop orders (or a failed read) shows none.
    ownerStopsSource(businessId, pageId).read().then((reply) => { if (!cancelled && "data" in reply) setStops(reply.data.stops ?? {}); }, () => undefined);
    return () => { cancelled = true; };
  }, [read, businessId, pageId]);

  /** Shows the change at once and writes it; a refused write puts back what the server holds. */
  const change = useCallback((patch: Partial<Saved>, language: Locale = locale): Promise<boolean> => {
    const lost = closing() && cut.current && Date.now() - cut.current.at < CUT_MS ? cut.current.saved : {};
    const next = { ...wanted.current, ...lost, ...patch };
    wanted.current = next;
    setSaved(next);
    setState({ status: "saving" });
    return queue.add("modes", async () => {
      try {
        // A closing page cannot wait: the screen's other saves may never answer.
        if (!closing()) await writesRef.current.flush();
        const result = await sendNoted(onWay, orderModesPart(next.orderModes, parseOrderTimes(next.orderTimes)), writesRef.current.savedRevision(),
          (fence) => ownerPut<{ draftRevision: number; orderModes: Mode[]; orderTimes: OrderTimes }>(businessId, pageId, "/order-modes",
            { ...fence, orderModes: next.orderModes, orderTimes: next.orderTimes }, { keepalive: true }));
        if (!result) return true;
        cut.current = null;
        stored.current = { orderModes: result.orderModes, orderTimes: result.orderTimes };
        writesRef.current.adoptDraftRevision(result.draftRevision, stored.current);
        onSaved();
        if (wanted.current === next) setState({ status: "saved" });
        return true;
      } catch (error) {
        cut.current = ownerRequestErrorCode(error) === "offline" ? { saved: next, at: Date.now() } : null;
        wanted.current = stored.current;
        setSaved(stored.current);
        const clash = error instanceof OwnerConflictError;
        setState({
          status: "error",
          message: clash ? pick(language, "This page was changed on another phone or tab, so this wasn't saved.", "تغيّرت هذه الصفحة على هاتف أو تبويب آخر، فلم يُحفظ هذا التعديل.")
            : asError(error).message,
          retry: clash ? () => { setState({ status: "idle" }); void writesRef.current.reload().then(read); } : () => { void change(patch, language); },
        });
        return false;
      }
    }, closing());
  }, [businessId, pageId, locale, onSaved, read, queue, onWay, closing]);

  return { data, orderModes: saved.orderModes, orderTimes: saved.orderTimes, stops, loadError, reload: read, state, change };
}

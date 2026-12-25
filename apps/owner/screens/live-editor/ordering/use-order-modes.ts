// Owns the order types and their times on the ordering screens: one read of GET /order-modes, and each change written with
// PUT /order-modes, one at a time and after the screen's other saves, so none is fenced out by another. Excludes what is
// asked (ordering-screen.tsx, times-screen.tsx) and the times' working out (../editors/order-times-model.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { OwnerConflictError, ownerGet, ownerPut } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { ownerStopsSource } from "@/apps/owner/order-stops/sources";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import type { OrderStops } from "@/workers/phase1-foundation/src/domain/order-stops";
import type { OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";
import { pick, type Locale } from "../copy";
import type { EditorContext } from "../editors/photo-picker";
import type { SaveState } from "../question-screen/question-screen";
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

export function useOrderModes(ctx: EditorContext, writes: DraftWrites, onSaved: () => void) {
  const { businessId, pageId, locale } = ctx;
  const [data, setData] = useState<OwnerOrderModes | null>(null);
  const [saved, setSaved] = useState<Saved>({ orderModes: [], orderTimes: {} });
  const [stops, setStops] = useState<OrderStops>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>({ status: "idle" });
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const wanted = useRef<Saved>(saved);
  const stored = useRef<Saved>(saved);
  const writesRef = useRef(writes);
  writesRef.current = writes;

  const read = useCallback(async () => {
    setLoadError(null);
    try {
      const value = await ownerGet<OwnerOrderModes>(businessId, pageId, "/order-modes");
      const next = { orderModes: value.orderModes as Mode[], orderTimes: value.orderTimes };
      wanted.current = stored.current = next;
      setData(value);
      setSaved(next);
    } catch (error) {
      setLoadError(asError(error).message);
    }
  }, [businessId, pageId]);

  useEffect(() => {
    void read();
    let cancelled = false;
    // Only for the "Stopped" mark; a page that cannot stop orders (or a failed read) shows none.
    ownerStopsSource(businessId, pageId).read().then((reply) => { if (!cancelled && "data" in reply) setStops(reply.data.stops ?? {}); }, () => undefined);
    return () => { cancelled = true; };
  }, [read, businessId, pageId]);

  /** Shows the change at once and writes it; a refused write puts back what the server holds. */
  const change = useCallback((patch: Partial<Saved>, language: Locale = locale): Promise<boolean> => {
    const next = { ...wanted.current, ...patch };
    wanted.current = next;
    setSaved(next);
    setState({ status: "saving" });
    const run = chain.current.then(async () => {
      try {
        await writesRef.current.flush();
        const result = await ownerPut<{ draftRevision: number; orderModes: Mode[]; orderTimes: OrderTimes }>(businessId, pageId, "/order-modes",
          { expectedRevision: writesRef.current.savedRevision(), orderModes: next.orderModes, orderTimes: next.orderTimes }, { keepalive: true });
        stored.current = { orderModes: result.orderModes, orderTimes: result.orderTimes };
        writesRef.current.adoptDraftRevision(result.draftRevision, stored.current);
        onSaved();
        if (wanted.current === next) setState({ status: "saved" });
        return true;
      } catch (error) {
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
    });
    chain.current = run;
    return run;
  }, [businessId, pageId, locale, onSaved, read]);

  return { data, orderModes: saved.orderModes, orderTimes: saved.orderTimes, stops, loadError, reload: read, state, change };
}

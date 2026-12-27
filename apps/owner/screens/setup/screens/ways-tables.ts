// Owns the number of tables on the "ways" screen: read with the connected phones (GET /pager/subscriptions) and written
// with the pager's settings (PUT /pager/settings), as the staff phones screen does. It is saved shortly after it is typed
// or stepped, and at once when the box or the screen is left; until then it is also kept in this browser. Excludes what is
// drawn.
import { useCallback, useEffect, useRef, useState } from "react";
import { ownerGet, ownerPath, ownerRequest } from "@/apps/owner/api";
import { readWhole } from "@/apps/owner/number-text";
import { maxTableCount } from "@/workers/phase1-foundation/src/domain/pager-tables";
import { readTyped, typedKey, writeTyped } from "./orders-typed";

const FIELD = "tables";
const WAIT_MS = 700;

/** The count a text means: null for no limit (empty), undefined when it cannot be one. */
export function tableCountOf(text: string): number | null | undefined {
  const value = readWhole(text);
  return value === null ? null : value !== undefined && value >= 1 && value <= maxTableCount ? value : undefined;
}
const shown = (count: number | null) => (count === null ? "" : String(count));

export function useTableCount(businessId: string, pageId: string, wanted: boolean) {
  const key = typedKey(businessId, pageId);
  const store = typeof localStorage === "undefined" ? null : localStorage;
  const [text, setText] = useState("");
  /** "off": this page takes no table count here (a business with branches sets it on each branch). */
  const [status, setStatus] = useState<"loading" | "ready" | "off" | "load-error">("loading");
  const [failed, setFailed] = useState(false);
  const [clipped, setClipped] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const server = useRef("");
  const typed = useRef("");
  const ready = useRef(false);
  const timer = useRef(0);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));

  /** Saves what is in the box if the server holds something else; false when it cannot be saved. */
  const save = useCallback((keepalive = false) => {
    window.clearTimeout(timer.current);
    if (!ready.current) return Promise.resolve(true);
    const count = tableCountOf(typed.current);
    if (count === undefined) return Promise.resolve(false);
    const send = async () => {
      if (shown(count) === server.current) { writeTyped(store, key, FIELD, null); return true; }
      try {
        const result = await ownerRequest<{ clipped: number }>(ownerPath(businessId, pageId, "/pager/settings"),
          { method: "PUT", body: JSON.stringify({ tableCount: count }), headers: { "content-type": "application/json" }, keepalive: true });
        server.current = shown(count);
        if (tableCountOf(typed.current) === count) writeTyped(store, key, FIELD, null);
        setClipped(result?.clipped ?? 0);
        setFailed(false);
        return true;
      } catch {
        setFailed(true);
        return false;
      }
    };
    // a page being closed cannot wait its turn
    chain.current = keepalive ? send() : chain.current.then(send);
    return chain.current;
  }, [businessId, pageId, key, store]);

  const type = useCallback((next: string) => {
    typed.current = next;
    setText(next);
    setFailed(false);
    const before = readTyped(store, key, FIELD)?.had ?? [server.current];
    const count = tableCountOf(next);
    writeTyped(store, key, FIELD, { text: next, had: count === undefined ? before : [...before, shown(count)] });
    // typed digits wait for the box to be left: the "50" of "501" is not a number of tables
    window.clearTimeout(timer.current);
  }, [key, store]);

  useEffect(() => {
    if (!wanted) return;
    let live = true;
    setStatus("loading");
    ownerGet<{ tableCount: number | null }>(businessId, pageId, "/pager/subscriptions").then((result) => {
      if (!live) return;
      server.current = shown(result.tableCount ?? null);
      const held = readTyped(store, key, FIELD);
      // typed on an earlier visit and never saved, over what the server still holds
      const mine = held && held.text && held.had.includes(server.current) ? held.text : null;
      if (held && mine === null) writeTyped(store, key, FIELD, null);
      typed.current = mine ?? server.current;
      ready.current = true;
      setText(typed.current);
      setStatus("ready");
      if (mine !== null) void save();
    }, (error: unknown) => {
      if (!live) return;
      const code = (error as { status?: unknown }).status;
      setStatus(code === 404 || code === 409 ? "off" : "load-error");
    });
    return () => { live = false; };
  }, [wanted, businessId, pageId, key, store, save, attempt]);
  const leaving = useRef(save);
  leaving.current = save;
  useEffect(() => () => { void leaving.current(); }, []);

  const count = tableCountOf(text);
  return {
    text, type, save, status, failed, clipped, bad: count === undefined,
    step: (by: 1 | -1) => {
      const next = (count ?? 0) + by;
      if (next > maxTableCount) return;
      type(next < 1 ? "" : String(next));
      // a press is a choice: saved once the presses stop
      timer.current = window.setTimeout(() => void save(), WAIT_MS);
    },
    reload: () => setAttempt((value) => value + 1),
  };
}

// Owns reading and writing the settings of the "ready-time" screen of the new setup, by the Pager devices screen's own
// routes (/ready-buffer, /late-orders, /order-limits): a choice is saved as it is made, one write at a time, and one that
// failed is tried again by flush(). A number typed and not saved yet stays in this browser. Excludes the rules
// (ready-time-model.ts) and the screen (ready-time.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { ownerGet, ownerPut, ownerRequestErrorCode } from "@/apps/owner/api";
import { rememberLateMinutes } from "@/apps/owner/counter-ring/late";
import { readTyped, typedKey, typedValue, writeTyped, type Key, type Typed, type Values } from "./ready-time-model";

/** Which settings the plan has: the countdown comes with the ringing phone, the red order and the limits with staff extras. */
export type Has = { countdown: boolean; staff: boolean };

type Countdown = { minutes: number; defaultMinutes: number };
type Limits = { tableWaitingMax: number; phoneGapMinutes: number };

export function useReadySettings(businessId: string, pageId: string, has: Has) {
  const store = typeof localStorage === "undefined" ? null : localStorage;
  const key = typedKey(businessId, pageId);
  const [saved, setSaved] = useState<Values | null>(null);
  const [wanted, setWanted] = useState<Values>({});
  const [typed, setTypedState] = useState<Typed>(() => readTyped(store, key));
  /** Why they could not be read: "branches" when the page's branches each keep their own screen. */
  const [failed, setFailed] = useState<"branches" | "read" | null>(null);
  const [notSaved, setNotSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const now = useRef({ saved, wanted, typed });
  now.current = { saved, wanted, typed };
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));

  useEffect(() => {
    if (!has.countdown) return;
    let current = true;
    setFailed(null);
    Promise.all([
      ownerGet<Countdown>(businessId, pageId, "/ready-buffer"),
      has.staff ? ownerGet<{ minutes: number }>(businessId, pageId, "/late-orders") : null,
      has.staff ? ownerGet<Limits>(businessId, pageId, "/order-limits") : null,
    ]).then(([countdown, late, limits]) => {
      if (!current) return;
      const values: Values = { extra: countdown.minutes, untimed: countdown.defaultMinutes,
        ...(late ? { red: late.minutes } : {}), ...(limits ? { table: limits.tableWaitingMax, gap: limits.phoneGapMinutes } : {}) };
      now.current.saved = values;
      setSaved(values);
    }, (error) => { if (current) setFailed((error as { status?: unknown })?.status === 404 || ownerRequestErrorCode(error) === "not_found" ? "branches" : "read"); });
    return () => { current = false; };
  }, [businessId, pageId, has.countdown, has.staff, attempt]);

  const setTyped = useCallback((next: Typed) => {
    now.current.typed = next;
    setTypedState(next);
    writeTyped(store, key, next);
  }, [store, key]);

  /** Writes what differs from the server; true when nothing is left to write. */
  const write = useCallback(async (): Promise<boolean> => {
    const { saved: before, wanted: want } = now.current;
    if (!before) return true;
    const changed = (name: Key) => want[name] !== undefined && want[name] !== before[name];
    const put = <T,>(suffix: string, value: unknown) => ownerPut<T>(businessId, pageId, suffix, value, { keepalive: true });
    const done = (values: Values) => {
      now.current.saved = { ...now.current.saved, ...values };
      setSaved(now.current.saved);
    };
    try {
      if (changed("extra") || changed("untimed")) {
        const body = { ...(changed("extra") ? { minutes: want.extra } : {}), ...(changed("untimed") ? { defaultMinutes: want.untimed } : {}) };
        await put("/ready-buffer", body);
        done({ ...(body.minutes === undefined ? {} : { extra: body.minutes }), ...(body.defaultMinutes === undefined ? {} : { untimed: body.defaultMinutes }) });
      }
      if (changed("red")) {
        await put("/late-orders", { minutes: want.red });
        rememberLateMinutes(businessId, want.red!);
        done({ red: want.red! });
      }
      if (changed("table") || changed("gap")) {
        const table = want.table ?? before.table!, gap = want.gap ?? before.gap!;
        await put("/order-limits", { tableWaitingMax: table, phoneGapMinutes: gap });
        done({ table, gap });
      }
      setNotSaved(false);
      return true;
    } catch {
      setNotSaved(true);
      return false;
    }
  }, [businessId, pageId]);

  const save = useCallback(() => (saving.current = saving.current.then(write, write)), [write]);

  /** A pressed chip: shown and saved at once, and it replaces anything typed there. */
  const choose = useCallback((name: Key, value: number) => {
    now.current.wanted = { ...now.current.wanted, [name]: value };
    setWanted(now.current.wanted);
    if (now.current.typed[name] !== undefined) {
      const rest = { ...now.current.typed };
      delete rest[name];
      setTyped(rest);
    }
    void save();
  }, [save, setTyped]);

  const type = useCallback((name: Key, text: string) => setTyped({ ...now.current.typed, [name]: text }), [setTyped]);

  /** Saves what is typed, where it can be a value, and whatever failed before. False when something is typed wrong or not saved. */
  const flush = useCallback(async (): Promise<boolean> => {
    // nothing has been read, so there is nothing to lose: what is typed stays kept
    if (!now.current.saved) return true;
    const taken: Typed = {};
    let wrong = false;
    for (const [name, text] of Object.entries(now.current.typed) as Array<[Key, string]>) {
      const value = typedValue(name, text);
      if (value === null) { wrong = true; continue; }
      taken[name] = text;
      now.current.wanted = { ...now.current.wanted, [name]: value };
    }
    setWanted(now.current.wanted);
    const stored = await save();
    // typed text is dropped only once it is on the server, and not when more was typed meanwhile
    if (stored) {
      const left = { ...now.current.typed };
      for (const name of Object.keys(taken) as Key[]) if (left[name] === taken[name]) delete left[name];
      setTyped(left);
    }
    return stored && !wrong;
  }, [save, setTyped]);

  return {
    /** What the screen shows: the saved values with the owner's choices on top; null while they are read. */
    values: saved && { ...saved, ...wanted },
    saved, typed, failed, notSaved, choose, type, flush, retry: () => setAttempt((value) => value + 1),
  };
}

export type ReadySettings = ReturnType<typeof useReadySettings>;

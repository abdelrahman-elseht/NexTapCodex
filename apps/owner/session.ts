// Owns the owner app's signed-out signal: a Worker answer of 401 "unauthorized" (no session, or it ran out) tells the shell
// (workspace.tsx) to ask for the emailed code again. Other 401 codes, such as cashier mode's cashier_sign_in_required, are
// not a lost session. Also owns what decides how the app comes back: whose page this is (the first email discovery answered
// with), whether anything was typed on the screen now open, and the "Signed in again" line. Sign-out ends the session on
// the Worker, clears this phone (sign-out/device-data.ts) and reloads; a lost session clears its guests' data too.
import { useEffect, useSyncExternalStore } from "react";
import { clearDevice } from "./sign-out/device-data";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const changed = () => listeners.forEach((listener) => listener());

let signedOut = false;
let email: string | null = null;
/** Goes up at each sign-in on this screen, so a late 401 to a request sent before it does not sign the app out again. */
let signIns = 0;
/** A save was refused while signed out; a screen whose reads failed, with nothing typed, is simply loaded again. */
let saveRefused = false;
let typed = false;
let back = false;
/** How many screens say "Signed in again" in their own place, beside their Save button. */
let ownLines = 0;

export const ownerSignIns = () => signIns;
export const isSignedOut = () => signedOut;
export const ownerEmail = () => email;

/** The signed-in person's email, from discovery. Only the first counts: a later one may belong to another tab's sign-in. */
export function noteOwnerEmail(value: unknown): void {
  if (!email && typeof value === "string" && value) email = value;
}

/** Call with each owner API answer; a 401 "unauthorized" marks the app signed out. */
export function noteOwnerAnswer(status: number, body: unknown, sentIn = signIns, method = "GET"): void {
  if (sentIn !== signIns || status !== 401 || (body as { error?: unknown } | null)?.error !== "unauthorized") return;
  if (method !== "GET") saveRefused = true;
  if (signedOut) return;
  signedOut = true;
  back = false;
  // `signedOut`: someone pressed Sign out (here, or "Sign out the others"); without it the session just ran out.
  void clearDevice((body as { signedOut?: unknown }).signedOut === true ? "all" : "guests");
  changed();
}

/** Something was typed, ticked or picked on the screen now open. */
export function noteOwnerTyped(): void { typed = true; }
/** True when the screen now open holds something typed. */
export const ownerTyped = () => typed;
/** Another screen opened: what was typed on the last one has left the page. */
export function noteOwnerScreen(): void { typed = false; }

/** The same person signed in again over the page. False when the screen holds nothing of theirs and only failed to load,
 * so the caller reloads it instead. */
export function signedInAgain(): boolean {
  if (!typed && !saveRefused) return false;
  signedOut = false;
  saveRefused = false;
  signIns += 1;
  back = true;
  changed();
  return true;
}

/** A save is being sent: the "Signed in again" line has done its job. */
export function noteOwnerSave(): void {
  if (!back) return;
  back = false;
  changed();
}

export const useOwnerSignedOut = () => useSyncExternalStore(subscribe, isSignedOut, isSignedOut);
/** True from signing in again over the page until the next save. */
export const useSignedInAgain = () => useSyncExternalStore(subscribe, () => back, () => false);
/** For the shell's own line: true while no screen shows one in its own place. */
export const useSignedInAgainElsewhere = () => useSyncExternalStore(subscribe, () => back && ownLines === 0, () => false);
/** A screen that shows the line beside its Save button claims it while it is shown. */
export function useOwnSignedInLine(shown: boolean): void {
  useEffect(() => {
    if (!shown) return;
    ownLines += 1;
    changed();
    return () => { ownLines -= 1; changed(); };
  }, [shown]);
}

/** Ends this phone's session, clears the phone and starts the app again on the sign-in screen. False when the Worker did
 * not end it (offline): the phone then stays signed in, keeps everything and stays on the page. Buttons go through
 * sign-out/use-sign-out.tsx, which first says what may be only on this phone. */
export async function signOutOwner(): Promise<boolean> {
  const answer = await fetch("/owner/sign-out", { method: "POST", credentials: "same-origin" }).catch(() => null);
  if (!answer || !(answer.ok || answer.status === 401)) return false;
  // from here nothing more is sent, and a late answer cannot mark the phone signed in
  signedOut = true;
  await clearDevice("all");
  window.location.assign("/owner/");
  return true;
}

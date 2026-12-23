// Owns the owner app's signed-out signal: a Worker answer of 401 "unauthorized" (no session, or it ran out) tells the shell
// (workspace.tsx) to show the emailed-code sign-in screen (screens/sign-in.tsx). Other 401 codes, such as cashier mode's
// cashier_sign_in_required, are not a lost session. Sign-out ends the session on the Worker, then reloads.
type Listener = () => void;
const listeners = new Set<Listener>();
let signedOut = false;

/** Call with each owner API answer; a 401 "unauthorized" marks the app signed out. */
export function noteOwnerAnswer(status: number, body: unknown): void {
  if (status !== 401 || (body as { error?: unknown } | null)?.error !== "unauthorized") return;
  signedOut = true;
  listeners.forEach((listener) => listener());
}

/** Calls the listener when the app becomes signed out (at once if it already is); returns the unsubscribe. */
export function onOwnerSignedOut(listener: Listener): () => void {
  listeners.add(listener);
  if (signedOut) listener();
  return () => { listeners.delete(listener); };
}

/** Ends this phone's session and starts the app again on the sign-in screen. */
export async function signOutOwner(): Promise<void> {
  await fetch("/owner/sign-out", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
  window.location.assign("/owner/");
}

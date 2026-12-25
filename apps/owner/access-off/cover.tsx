// Covers an open page once its helper's access was turned off: first the clear screen; "Back to what I typed" shows the
// page as it was, with the same words and button in a bar at the bottom. Another screen brings the clear screen back.
import { useCallback, useEffect, useRef, useState } from "react";
import { ownerRequest } from "../api";
import { ownerEmail, ownerTyped } from "../session";
import { useSignOut } from "../sign-out/use-sign-out";
import { AccessOffPanel, AskOwnerButton } from "./panel";
import { isAccessOff } from "./store";
import { words, type Locale } from "./words";

export default function AccessOffCover({ locale, businessId, pageId, name, refused, screen, onOthers }: {
  locale: Locale; businessId: string; pageId: string; name: string | null; refused: boolean;
  /** Changes when another screen opens. */
  screen: string; onOthers?: (() => void) | undefined;
}) {
  const [backOn, setBackOn] = useState<string | null>(null);
  const open = backOn !== screen;
  const leave = useSignOut(locale);
  const dialog = useRef<HTMLDialogElement>(null);
  const hasTyped = name !== null && (refused || ownerTyped());
  const email = ownerEmail() ?? "";
  // The sign-out question is an ordinary window: the browser's top layer would hide it, so the cover steps aside for it.
  const covering = open && !leave.asking;

  useEffect(() => {
    const element = dialog.current;
    if (!covering || !element) return;
    if (!element.open) element.showModal?.();
    // Escape would close the window underneath.
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); } };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); if (element.open) element.close?.(); };
  }, [covering]);

  async function check() {
    try { await ownerRequest("/owner/discovery"); } catch { return "offline" as const; }
    if (isAccessOff(businessId, pageId)) return "still" as const;
    // With nothing typed to keep, the screens that failed to load are simply opened again.
    if (!hasTyped) window.location.reload();
    return "back" as const;
  }

  // The top layer, so a window already open does not hide the bar.
  const lift = useCallback((element: HTMLDivElement | null) => { if (element && !element.matches("[popover]:popover-open")) element.showPopover?.(); }, []);

  return (<>
    {covering && (
      <dialog ref={dialog} data-testid="owner-access-off" onCancel={(event) => event.preventDefault()}
        className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-y-auto overscroll-contain border-0 bg-background p-0 text-foreground">
        <AccessOffPanel locale={locale} name={name} email={email} unsaved={refused} onCheck={check}
          onBack={hasTyped ? () => setBackOn(screen) : undefined} onOthers={onOthers} onSignOut={leave.signOut} leaving={leave.busy} />
      </dialog>
    )}
    {!open && (
      <div ref={lift} popover="manual" data-testid="owner-access-off-bar"
        className="fixed inset-x-0 top-auto bottom-[var(--nx-bar,0px)] z-50 m-0 mx-auto grid h-fit w-full max-w-md gap-2 border-0 border-t bg-background p-3 text-center text-foreground">
        <p role="alert" className="text-sm text-destructive">{refused ? words[locale].barNotSaved : words[locale].bar}</p>
        <AskOwnerButton locale={locale} name={name} email={email} />
      </div>
    )}
    {leave.sheet}
  </>);
}

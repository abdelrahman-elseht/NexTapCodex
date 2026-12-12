import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { useLocale } from "./locale";

type DialogComponent = typeof import("./action-palette-dialog").default;
let loadedDialog: DialogComponent | null = null;
let dialogPending: Promise<DialogComponent> | undefined;
// Loads the dialog once; a failed load (offline) is retried on the next try.
function loadDialog() {
  dialogPending ??= import("./action-palette-dialog").then(
    (module) => (loadedDialog = module.default),
    (error: unknown) => {
      dialogPending = undefined;
      throw error;
    },
  );
  return dialogPending;
}
const warmDialog = () => void loadDialog().catch(() => undefined);

export interface PaletteAction {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  icon?: ReactNode;
  onSelect: () => void;
}

/** Pressable and keyboard-triggered action picker shared by app shells. */
export function ActionPalette({
  actions,
  label = "Open action palette",
  triggerText,
}: {
  actions: readonly PaletteAction[];
  label?: string;
  triggerText?: string;
}) {
  const ar = useLocale() === "ar";
  const [open, setOpen] = useState(false);
  // Set once the dialog code has arrived; it then stays mounted so closing keeps its exit animation.
  const [Dialog, setDialog] = useState(() => loadedDialog);
  useEffect(() => {
    if (!open || Dialog) return;
    let live = true;
    loadDialog().then(
      (component) => live && setDialog(() => component),
      () => live && setOpen(false),
    );
    return () => {
      live = false;
    };
  }, [open, Dialog]);
  const opener = useRef<HTMLButtonElement>(null);
  const shortcut =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform)
      ? "⌘ K"
      : "Ctrl K";

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        // Start fetching the dialog as soon as the user reaches for the button.
        onPointerEnter={warmDialog}
        onFocus={warmDialog}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+K Meta+K"
        aria-label={label}
      >
        {triggerText ?? (ar ? "الإجراءات" : "Actions")}{" "}
        <kbd
          aria-hidden="true"
          className="ms-2 hidden rounded border border-input px-1.5 py-0.5 text-xs md:inline"
        >
          {shortcut}
        </kbd>
      </Button>
      {/* The dialog and its search code (cmdk) load on first use, so they stay out of the app's first download. */}
      {Dialog && (
        <Dialog
          actions={actions}
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) requestAnimationFrame(() => opener.current?.focus());
          }}
          onActionDone={() => setOpen(false)}
        />
      )}
    </>
  );
}

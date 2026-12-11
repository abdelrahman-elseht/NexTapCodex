import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/apps/shared/components/ui/command";
import { Button } from "@/apps/shared/components/ui/button";
import { useLocale } from "./locale";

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
      <CommandDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) requestAnimationFrame(() => opener.current?.focus());
        }}
      >
        <Command>
          <CommandInput
            placeholder={ar ? "ابحث عن إجراء…" : "Find an action…"}
            aria-label={ar ? "البحث عن إجراء" : "Find an action"}
          />
          <CommandList>
            <CommandEmpty>{ar ? "لا توجد إجراءات مطابقة." : "No matching actions."}</CommandEmpty>
            {[...new Set(actions.map((action) => action.group))].map(
              (group) => (
                <CommandGroup key={group} heading={group}>
                  {actions
                    .filter((action) => action.group === group)
                    .map((action) => (
                      <CommandItem
                        key={action.id}
                        value={action.label}
                        onSelect={() => {
                          action.onSelect();
                          setOpen(false);
                        }}
                      >
                        {action.icon}
                        <span>{action.label}</span>
                        {action.shortcut && (
                          <kbd className="ms-auto text-xs text-muted-foreground">
                            {action.shortcut}
                          </kbd>
                        )}
                      </CommandItem>
                    ))}
                </CommandGroup>
              ),
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
